import { getMoyskladCustomerOrderStatus, getMoyskladCustomerOrderStates, setMoyskladCustomerOrderState } from "@/lib/moysklad";
import { lockMoyskladOrderMutation } from "@/lib/moysklad-order-lock";
import { prisma } from "@/lib/prisma";

const CANCELLED_STATUS_NAMES = ["Отменен", "Отклонен", "Удален", "Возврат"];

export async function markOzonOrderPaid(orderId: string, ozonOrderId: string) {
  await prisma.order.updateMany({
    where: { id: orderId, status: "PENDING", ozonOrderId },
    data: { status: "PAID" },
  });
}

export async function markOzonOrderCancelled(orderId: string) {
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
