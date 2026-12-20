import "server-only";
import { prisma } from "@/lib/prisma";
import { lockMoyskladOrderMutation } from "@/lib/moysklad-order-lock";
import { getMoyskladOrderAutoCancelMs } from "@/lib/order-policy";
import { syncOzonOrderMoyskladStatus } from "@/lib/ozon-order-status";
import {
  getMoyskladAvailableStock,
  getMoyskladCustomerOrderStatus,
  getMoyskladCustomerOrderStates,
  moyskladIsConfigured,
  MoyskladError,
  setMoyskladCustomerOrderState,
} from "@/lib/moysklad";

const STOCK_REFRESH_MS = 30_000;
const ORDER_STATUS_REFRESH_MS = 60_000;
const OLD_ORDER_STATUS_REFRESH_MS = 15 * 60_000;
const AUTO_CANCEL_RETRY_MS = 15 * 60_000;
const ORDER_STATES_REFRESH_MS = 5 * 60_000;
const PAYMENT_STATUS_SYNC_MS = 10_000;
const JOB_LEASE_MS = 90_000;
const LOOP_INTERVAL_MS = 5_000;
const MAX_ORDERS_PER_SYNC = 10;
const CANCELLED_STATUS_NAMES = ["Отменен", "Отклонен", "Удален", "Возврат"];

type SyncJobId = "stock" | "order-statuses" | "order-expiration" | "order-states" | "payment-statuses";
type OrderState = Awaited<ReturnType<typeof getMoyskladCustomerOrderStates>>[number];

const globalForSync = globalThis as typeof globalThis & {
  moyskladSyncSchedulerStarted?: boolean;
};

async function claimJob(id: SyncJobId) {
  const now = new Date();
  await prisma.moyskladSyncTask.upsert({
    where: { id },
    create: { id, nextRunAt: new Date(0), updatedAt: now },
    update: {},
  });

  const leaseUntil = new Date(now.getTime() + JOB_LEASE_MS);
  const result = await prisma.moyskladSyncTask.updateMany({
    where: {
      id,
      nextRunAt: { lte: now },
      OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }],
    },
    data: { leaseUntil, lastAttemptAt: now },
  });
  return result.count === 1 ? leaseUntil : null;
}

async function runJob(
  id: SyncJobId,
  intervalMs: number,
  work: () => Promise<unknown>,
) {
  const leaseUntil = await claimJob(id);
  if (!leaseUntil) return;

  try {
    const payload = await work();
    const now = new Date();
    await prisma.moyskladSyncTask.updateMany({
      where: { id, leaseUntil },
      data: {
        leaseUntil: null,
        nextRunAt: new Date(now.getTime() + intervalMs),
        lastSuccessAt: now,
        lastError: null,
        ...(payload === undefined ? {} : { payload: payload as object }),
      },
    });
  } catch (error) {
    const now = new Date();
    const message =
      error instanceof Error ? error.message : "Не удалось синхронизировать данные МойСклад.";
    await prisma.moyskladSyncTask.updateMany({
      where: { id, leaseUntil },
      data: {
        leaseUntil: null,
        nextRunAt: new Date(now.getTime() + intervalMs),
        lastError: message.slice(0, 255),
      },
    });
    if (!(error instanceof MoyskladError && error.suppressed)) {
      console.error(`Ошибка фоновой синхронизации МойСклад (${id}).`, error);
    }
  }
}

async function refreshStockSnapshot() {
  const storeId = process.env.MOYSKLAD_STORE_ID?.trim();
  if (!storeId) throw new Error("Не задан MOYSKLAD_STORE_ID.");

  const teas = await prisma.tea.findMany({
    where: { isActive: true, moyskladAssortmentId: { not: null } },
    select: { moyskladAssortmentId: true },
  });
  const assortmentIds = teas.flatMap((tea) =>
    tea.moyskladAssortmentId ? [tea.moyskladAssortmentId] : [],
  );
  const stock = await getMoyskladAvailableStock(assortmentIds);
  const fetchedAt = new Date();
  const rows = assortmentIds.map((assortmentId) => ({
    storeId,
    assortmentId,
    availableStock: stock.get(assortmentId) ?? 0,
    fetchedAt,
  }));

  await prisma.$transaction(async (tx) => {
    await tx.moyskladStockSnapshot.deleteMany({ where: { storeId } });
    if (rows.length > 0) {
      await tx.moyskladStockSnapshot.createMany({ data: rows });
    }
  });
}

function wasCancelled(name: string, type: string | null) {
  return type === "Unsuccessful" || CANCELLED_STATUS_NAMES.includes(name);
}

async function refreshPendingOrderStatuses() {
  let firstStatusFailure: unknown = null;
  const now = Date.now();
  const autoCancelBefore = new Date(now - getMoyskladOrderAutoCancelMs());
  const recentCheckBefore = new Date(now - ORDER_STATUS_REFRESH_MS);
  const oldCheckBefore = new Date(now - OLD_ORDER_STATUS_REFRESH_MS);
  const orders = await prisma.order.findMany({
    where: {
      status: "PENDING",
      moyskladOrderId: { not: null },
      OR: [
        {
          createdAt: { gt: autoCancelBefore },
          OR: [
            { moyskladStatusCheckedAt: null },
            { moyskladStatusCheckedAt: { lte: recentCheckBefore } },
          ],
        },
        {
          createdAt: { lte: autoCancelBefore },
          OR: [
            { moyskladStatusCheckedAt: null },
            { moyskladStatusCheckedAt: { lte: oldCheckBefore } },
          ],
        },
      ],
    },
    orderBy: [
      { moyskladStatusCheckedAt: { sort: "asc", nulls: "first" } },
      { createdAt: "asc" },
      { id: "asc" },
    ],
    take: MAX_ORDERS_PER_SYNC,
    select: { id: true, moyskladOrderId: true },
  });

  for (const order of orders) {
    if (!order.moyskladOrderId) continue;
    try {
      const externalStatus = await getMoyskladCustomerOrderStatus(order.moyskladOrderId);
      const cancelled = wasCancelled(externalStatus.name, externalStatus.type);
      const isNew =
        externalStatus.name.trim().toLocaleLowerCase("ru") === "новый";

      await prisma.order.updateMany({
        where: {
          id: order.id,
          status: "PENDING",
          moyskladOrderId: order.moyskladOrderId,
        },
        data: {
          moyskladStatus: externalStatus.name,
          moyskladStatusType: externalStatus.type,
          moyskladStatusCheckedAt: new Date(),
          ...(cancelled
            ? { status: "REJECTED" as const }
            : !isNew
              ? { status: "PAID" as const }
              : {}),
        },
      });
    } catch (error) {
      await prisma.order.updateMany({
        where: { id: order.id, status: "PENDING", moyskladOrderId: order.moyskladOrderId },
        data: { moyskladStatusCheckedAt: new Date() },
      }).catch(() => undefined);
      if (!(error instanceof MoyskladError && error.suppressed)) {
        console.error(`Не удалось обновить статус заказа ${order.id} из МойСклад.`, error);
      }
      firstStatusFailure ??= error;
    }
  }
  if (firstStatusFailure) throw firstStatusFailure;
}

async function autoCancelExpiredOrders() {
  const now = Date.now();
  const cutoff = new Date(now - getMoyskladOrderAutoCancelMs());
  const retryBefore = new Date(now - AUTO_CANCEL_RETRY_MS);
  const orders = await prisma.order.findMany({
    where: {
      status: "PENDING",
      createdAt: { lte: cutoff },
      OR: [
        { moyskladAutoCancelAttemptedAt: null },
        { moyskladAutoCancelAttemptedAt: { lte: retryBefore } },
      ],
    },
    orderBy: [
      { moyskladAutoCancelAttemptedAt: { sort: "asc", nulls: "first" } },
      { createdAt: "asc" },
      { id: "asc" },
    ],
    take: MAX_ORDERS_PER_SYNC,
    select: { id: true },
  });

  let firstFailure: unknown = null;
  for (const order of orders) {
    try {
      await prisma.$transaction(async (tx) => {
        await lockMoyskladOrderMutation(tx, order.id);
        const current = await tx.order.findUnique({
          where: { id: order.id },
          select: { id: true, status: true, createdAt: true, moyskladOrderId: true },
        });
        if (!current || current.status !== "PENDING" || current.createdAt > cutoff) return;
        const attemptedAt = new Date();

        if (!current.moyskladOrderId) {
          await tx.order.update({
            where: { id: current.id },
            data: {
              status: "REJECTED",
              moyskladSyncRequired: false,
              moyskladAutoCancelAttemptedAt: attemptedAt,
            },
          });
          return;
        }

        const externalStatus = await getMoyskladCustomerOrderStatus(current.moyskladOrderId);
        if (wasCancelled(externalStatus.name, externalStatus.type)) {
          await tx.order.update({
            where: { id: current.id },
            data: {
              status: "REJECTED",
              moyskladStatus: externalStatus.name,
              moyskladStatusType: externalStatus.type,
              moyskladStatusCheckedAt: attemptedAt,
              moyskladAutoCancelAttemptedAt: attemptedAt,
            },
          });
          return;
        }

        if (externalStatus.name.trim().toLocaleLowerCase("ru") !== "новый") {
          await tx.order.update({
            where: { id: current.id },
            data: {
              status: "PAID",
              moyskladStatus: externalStatus.name,
              moyskladStatusType: externalStatus.type,
              moyskladStatusCheckedAt: attemptedAt,
              moyskladAutoCancelAttemptedAt: attemptedAt,
            },
          });
          return;
        }

        const states = await getCachedMoyskladCustomerOrderStates();
        const unsuccessfulState = states?.find(
          (state) =>
            state.stateType === "Unsuccessful" &&
            state.name.trim().toLocaleLowerCase("ru").replaceAll("ё", "е") === "отменен",
        );
        if (!unsuccessfulState) {
          throw new Error("В МойСклад не найден статус «Отменен» типа «Неуспешный» для автоотмены.");
        }

        const cancelledStatus = await setMoyskladCustomerOrderState(
          current.moyskladOrderId,
          unsuccessfulState.id,
          true,
        );
        await tx.order.update({
          where: { id: current.id },
          data: {
            status: "REJECTED",
            moyskladStatus: cancelledStatus.name,
            moyskladStatusType: cancelledStatus.type,
            moyskladStatusCheckedAt: new Date(),
            moyskladAutoCancelAttemptedAt: attemptedAt,
          },
        });
      }, { maxWait: 10_000, timeout: 90_000 });
    } catch (error) {
      firstFailure ??= error;
      await prisma.order.updateMany({
        where: { id: order.id, status: "PENDING" },
        data: { moyskladAutoCancelAttemptedAt: new Date() },
      }).catch(() => undefined);
      if (!(error instanceof MoyskladError && error.suppressed)) {
        console.error(`Не удалось автоматически отменить заказ ${order.id}.`, error);
      }
    }
  }
  if (firstFailure) throw firstFailure;
}

async function syncOzonPaymentStatuses() {
  const orders = await prisma.order.findMany({
    where: {
      status: { in: ["PAID", "REJECTED"] },
      moyskladOrderId: { not: null },
      moyskladSyncRequired: true,
    },
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    take: MAX_ORDERS_PER_SYNC,
    select: { id: true },
  });

  let firstFailure: unknown = null;
  for (const order of orders) {
    try {
      await syncOzonOrderMoyskladStatus(order.id);
    } catch (error) {
      firstFailure ??= error;
      if (!(error instanceof MoyskladError && error.suppressed)) {
        console.error(`Не удалось синхронизировать оплату заказа ${order.id} с МойСклад.`, error);
      }
    }
  }
  if (firstFailure) throw firstFailure;
}

async function refreshOrderStates(): Promise<OrderState[]> {
  return getMoyskladCustomerOrderStates();
}

function isOrderStateList(value: unknown): value is OrderState[] {
  return (
    Array.isArray(value) &&
    value.every(
      (state) =>
        typeof state === "object" &&
        state !== null &&
        "id" in state &&
        typeof state.id === "string" &&
        "name" in state &&
        typeof state.name === "string" &&
        "stateType" in state &&
        (typeof state.stateType === "string" || state.stateType === null),
    )
  );
}

export async function getCachedMoyskladCustomerOrderStates() {
  const task = await prisma.moyskladSyncTask.findUnique({
    where: { id: "order-states" },
    select: { payload: true },
  });
  return isOrderStateList(task?.payload) ? task.payload : null;
}

export async function runMoyskladSyncCycle() {
  if (!moyskladIsConfigured()) return;
  await Promise.allSettled([
    runJob("stock", STOCK_REFRESH_MS, refreshStockSnapshot),
    runJob("order-statuses", ORDER_STATUS_REFRESH_MS, refreshPendingOrderStatuses),
    runJob("order-expiration", ORDER_STATUS_REFRESH_MS, autoCancelExpiredOrders),
    runJob("order-states", ORDER_STATES_REFRESH_MS, refreshOrderStates),
    runJob("payment-statuses", PAYMENT_STATUS_SYNC_MS, syncOzonPaymentStatuses),
  ]);
}

export function startMoyskladSyncScheduler() {
  if (globalForSync.moyskladSyncSchedulerStarted || !moyskladIsConfigured()) return;
  globalForSync.moyskladSyncSchedulerStarted = true;

  void (async () => {
    while (true) {
      try {
        await runMoyskladSyncCycle();
      } catch (error) {
        console.error("Не удалось запустить фоновую синхронизацию МойСклад.", error);
      }
      await new Promise((resolve) => setTimeout(resolve, LOOP_INTERVAL_MS));
    }
  })();
}
