import { getMoyskladCustomerOrderStatus, getMoyskladCustomerOrderStates, setMoyskladCustomerOrderState } from "@/lib/moysklad";
import { lockMoyskladOrderMutation } from "@/lib/moysklad-order-lock";
import { prisma } from "@/lib/prisma";

const CANCELLED_STATUS_NAMES = ["Отменен", "Отклонен", "Удален", "Возврат"];
const PAID_STATUS_NAMES = ["Оплачен", "Оплата получена", "Оплата прошла"];

function normalizeStateName(name: string) {
  return name.trim().toLocaleLowerCase("ru").replaceAll("ё", "е");
}

export async function markOzonOrderPaid(orderId: string, ozonOrderId: string) {
  await prisma.$transaction(async (tx) => {
    await lockMoyskladOrderMutation(tx, orderId);
    const order = await tx.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        status: true,
        ozonOrderId: true,
        moyskladOrderId: true,
      },
    });
    if (!order || order.ozonOrderId !== ozonOrderId || order.status !== "PENDING") return;

    let moyskladStatus: { name: string; type: string | null } | null = null;
    if (order.moyskladOrderId) {
      moyskladStatus = await getMoyskladCustomerOrderStatus(order.moyskladOrderId);
      const paidNames = new Set(PAID_STATUS_NAMES.map(normalizeStateName));
      if (
        moyskladStatus.type !== "Successful" &&
        !paidNames.has(normalizeStateName(moyskladStatus.name))
      ) {
        const states = await getMoyskladCustomerOrderStates();
        const paidState = states.find(
          (state) =>
            state.stateType !== "Unsuccessful" &&
            paidNames.has(normalizeStateName(state.name)),
        );
        if (!paidState) {
          throw new Error(
            "В МойСклад не найден успешный статус оплаты «Оплачен». Добавьте его к статусам заказов и попробуйте снова.",
          );
        }
        if (paidState) {
          moyskladStatus = await setMoyskladCustomerOrderState(
            order.moyskladOrderId,
            paidState.id,
            false,
          );
        }
      }
    }

    await tx.order.update({
      where: { id: order.id },
      data: {
        status: "PAID",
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
            normalizeStateName(state.name) === "отменен",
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
