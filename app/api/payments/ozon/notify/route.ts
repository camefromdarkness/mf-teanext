import { NextResponse } from "next/server";
import {
  cancelOzonCheckoutOrder,
  getOzonCheckoutOrderStatus,
  verifyOzonNotification,
} from "@/lib/ozon-acquiring";
import {
  getMoyskladCustomerOrderStatus,
  getMoyskladCustomerOrderStates,
  setMoyskladCustomerOrderState,
} from "@/lib/moysklad";
import { lockMoyskladOrderMutation } from "@/lib/moysklad-order-lock";
import { prisma } from "@/lib/prisma";

const CANCELLED_STATUS_NAMES = ["Отменен", "Отклонен", "Удален", "Возврат"];

async function markOrderCancelled(orderId: string) {
  await prisma.$transaction(async (tx) => {
    await lockMoyskladOrderMutation(tx, orderId);
    const order = await tx.order.findUnique({
      where: { id: orderId },
      select: { id: true, status: true, moyskladOrderId: true },
    });
    if (!order || order.status === "PAID") return;

    let moyskladStatus: { name: string; type: string | null } | null = null;
    if (order.moyskladOrderId) {
      moyskladStatus = await getMoyskladCustomerOrderStatus(order.moyskladOrderId);
      const alreadyCancelled =
        moyskladStatus.type === "Unsuccessful" ||
        CANCELLED_STATUS_NAMES.includes(moyskladStatus.name);
      if (!alreadyCancelled) {
        const states = await getMoyskladCustomerOrderStates();
        const cancelledState = states.find(
          (state) =>
            state.stateType === "Unsuccessful" &&
            state.name.trim().toLocaleLowerCase("ru").replaceAll("ё", "е") === "отменен",
        );
        if (!cancelledState) {
          throw new Error("В МойСклад не найден статус «Отменен» для неуспешного заказа.");
        }
        moyskladStatus = await setMoyskladCustomerOrderState(
          order.moyskladOrderId,
          cancelledState.id,
          true,
        );
      }
    }

    await tx.order.update({
      where: { id: order.id },
      data: {
        status: "REJECTED",
        ...(moyskladStatus
          ? {
              moyskladStatus: moyskladStatus.name,
              moyskladStatusType: moyskladStatus.type,
              moyskladStatusCheckedAt: new Date(),
            }
          : {}),
      },
    });
  }, { maxWait: 10_000, timeout: 90_000 });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Некорректное уведомление." }, { status: 400 });
  }

  const notification = verifyOzonNotification(body);
  if (!notification || notification.currencyCode !== "643") {
    return NextResponse.json({ error: "Подпись уведомления не прошла проверку." }, { status: 401 });
  }

  if (!notification.extOrderID.startsWith("mf-web-")) {
    return NextResponse.json({ error: "Уведомление не соответствует заказу." }, { status: 409 });
  }
  const order = await prisma.order.findFirst({
    where: {
      ozonOrderId: notification.orderID,
      id: notification.extOrderID.replace(/^mf-web-/, ""),
    },
    select: { id: true, total: true },
  });
  if (!order || notification.amount !== order.total * 100) {
    return NextResponse.json({ error: "Уведомление не соответствует заказу." }, { status: 409 });
  }

  if (notification.status !== "Completed" && notification.status !== "Rejected") {
    return NextResponse.json({ ok: true });
  }

  const ozonStatus = await getOzonCheckoutOrderStatus(
    notification.orderID,
    notification.extOrderID,
  );
  if (ozonStatus === "STATUS_PAID") {
    await prisma.order.updateMany({
      where: { id: order.id, status: "PENDING", ozonOrderId: notification.orderID },
      data: { status: "PAID" },
    });
  } else if (
    notification.status === "Rejected" ||
    ozonStatus === "STATUS_CANCELED" ||
    ozonStatus === "STATUS_EXPIRED"
  ) {
    if (ozonStatus !== "STATUS_CANCELED" && ozonStatus !== "STATUS_EXPIRED") {
      await cancelOzonCheckoutOrder(notification.orderID);
    }
    await markOrderCancelled(order.id);
  }
  return NextResponse.json({ ok: true });
}
