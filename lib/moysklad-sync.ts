import "server-only";
import { prisma } from "@/lib/prisma";
import {
  getMoyskladAvailableStock,
  getMoyskladCustomerOrderStatus,
  getMoyskladCustomerOrderStates,
  moyskladIsConfigured,
  MoyskladError,
} from "@/lib/moysklad";

const STOCK_REFRESH_MS = 30_000;
const ORDER_STATUS_REFRESH_MS = 60_000;
const ORDER_STATES_REFRESH_MS = 5 * 60_000;
const JOB_LEASE_MS = 90_000;
const LOOP_INTERVAL_MS = 5_000;
const MAX_ORDERS_PER_SYNC = 10;
const MAX_PARALLEL_STATUS_REQUESTS = 4;
const CANCELLED_STATUS_NAMES = ["Отменен", "Отклонен", "Удален", "Возврат"];

type SyncJobId = "stock" | "order-statuses" | "order-states";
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
  const cutoff = new Date(Date.now() - ORDER_STATUS_REFRESH_MS);
  const orders = await prisma.order.findMany({
    where: {
      status: "PENDING",
      moyskladOrderId: { not: null },
      OR: [
        { moyskladStatusCheckedAt: null },
        { moyskladStatusCheckedAt: { lte: cutoff } },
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

  for (let index = 0; index < orders.length; index += MAX_PARALLEL_STATUS_REQUESTS) {
    const batch = orders.slice(index, index + MAX_PARALLEL_STATUS_REQUESTS);
    const results = await Promise.allSettled(
      batch.map(async (order) => {
        if (!order.moyskladOrderId) return;
        const externalStatus = await getMoyskladCustomerOrderStatus(order.moyskladOrderId);
        const cancelled = wasCancelled(externalStatus.name, externalStatus.type);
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
            ...(cancelled ? { status: "REJECTED" as const } : {}),
          },
        });
      }),
    );
    const failure = results.find((result) => result.status === "rejected");
    if (failure?.status === "rejected") throw failure.reason;
  }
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
    runJob("order-states", ORDER_STATES_REFRESH_MS, refreshOrderStates),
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
