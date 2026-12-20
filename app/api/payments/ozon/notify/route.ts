import { NextResponse } from "next/server";
import {
  cancelOzonCheckoutOrder,
  getOzonCheckoutOrderStatus,
  verifyOzonNotification,
} from "@/lib/ozon-acquiring";
import { prisma } from "@/lib/prisma";
import { markOzonOrderCancelled, markOzonOrderPaid } from "@/lib/ozon-order-status";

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
    await markOzonOrderPaid(order.id, notification.orderID);
  } else if (
    notification.status === "Rejected" ||
    ozonStatus === "STATUS_CANCELED" ||
    ozonStatus === "STATUS_EXPIRED"
  ) {
    if (ozonStatus !== "STATUS_CANCELED" && ozonStatus !== "STATUS_EXPIRED") {
      await cancelOzonCheckoutOrder(notification.orderID);
    }
    await markOzonOrderCancelled(order.id);
  }
  return NextResponse.json({ ok: true });
}
