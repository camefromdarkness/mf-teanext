import "server-only";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import {
  canAcquireMoyskladRateSlot,
  computeMoyskladRateWaitMs,
} from "@/lib/moysklad-rate-limit-core.mjs";

const API_BUDGET_WINDOW_MS = 3_000;
const API_REQUEST_LEASE_MS = 30_000;
const ENTITY_PUT_WINDOW_MS = 60_000;
const MAX_QUEUE_WAIT_MS = 15_000;

export class MoyskladApiQueueTimeoutError extends Error {
  constructor() {
    super("Очередь запросов к МойСклад перегружена. Повторите попытку через несколько секунд.");
    this.name = "MoyskladApiQueueTimeoutError";
  }
}

function entityPutKey(path: string) {
  const segments = path.split("?", 1)[0].split("/").filter(Boolean);
  return segments.length >= 3 ? `/${segments.slice(0, 3).join("/")}` : path;
}

export async function acquireMoyskladApiSlot(path: string, method: string) {
  const startedAt = Date.now();
  const units = path.startsWith("/report/stock/all/") ? 5 : 4;
  const putEntity = method === "PUT" ? entityPutKey(path) : null;

  while (true) {
    const now = Date.now();
    if (now - startedAt >= MAX_QUEUE_WAIT_MS) {
      throw new MoyskladApiQueueTimeoutError();
    }
    const currentTime = new Date(now);
    const windowStart = new Date(now - API_BUDGET_WINDOW_MS);
    const putWindowStart = new Date(now - ENTITY_PUT_WINDOW_MS);
    const expiresAt = new Date(now + API_REQUEST_LEASE_MS);
    const id = randomUUID();
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        WITH lock_guard AS MATERIALIZED (
          SELECT pg_advisory_xact_lock(846212, 1)
        )
        SELECT 1 AS locked FROM lock_guard
      `;
      await tx.moyskladApiRequest.deleteMany({
        where: { requestedAt: { lte: putWindowStart }, expiresAt: { lte: currentTime } },
      });
      const [rawUsage] = await tx.$queryRaw<{
        usedUnits: bigint;
        activeRequests: bigint;
        oldestRequest: Date | null;
        earliestLease: Date | null;
        entityPuts: bigint;
        oldestEntityPut: Date | null;
      }[]>`
        SELECT
          COALESCE(SUM("units") FILTER (WHERE "requestedAt" > ${windowStart}), 0)::bigint AS "usedUnits",
          COUNT(*) FILTER (WHERE "expiresAt" > ${currentTime})::bigint AS "activeRequests",
          MIN("requestedAt") FILTER (WHERE "requestedAt" > ${windowStart}) AS "oldestRequest",
          MIN("expiresAt") FILTER (WHERE "expiresAt" > ${currentTime}) AS "earliestLease",
          COUNT(*) FILTER (WHERE "putEntity" = ${putEntity} AND "requestedAt" > ${putWindowStart})::bigint AS "entityPuts",
          MIN("requestedAt") FILTER (WHERE "putEntity" = ${putEntity} AND "requestedAt" > ${putWindowStart}) AS "oldestEntityPut"
        FROM "MoyskladApiRequest"
      `;
      const usedUnits = Number(rawUsage.usedUnits);
      const activeRequests = Number(rawUsage.activeRequests);
      const entityPuts = Number(rawUsage.entityPuts);
      const usage = {
        usedUnits,
        activeRequests,
        oldestRequest: rawUsage.oldestRequest,
        earliestLease: rawUsage.earliestLease,
        entityPuts,
        oldestEntityPut: rawUsage.oldestEntityPut,
      };

      if (canAcquireMoyskladRateSlot(usage, units, putEntity)) {
        await tx.moyskladApiRequest.create({
          data: { id, requestedAt: currentTime, expiresAt, units, putEntity },
        });
        return { acquired: true, waitMs: 0 };
      }

      return {
        acquired: false,
        waitMs: computeMoyskladRateWaitMs(
          usage,
          units,
          putEntity,
          now,
        ),
      };
    });

    if (result.acquired) {
      return () =>
        prisma.moyskladApiRequest.updateMany({
          where: { id },
          data: { expiresAt: new Date() },
        }).catch(() => undefined);
    }
    const remainingMs = MAX_QUEUE_WAIT_MS - (Date.now() - startedAt);
    if (remainingMs <= 0) continue;
    const jitterMs = Math.floor(Math.random() * 50);
    await new Promise((resolve) => setTimeout(resolve, Math.min(result.waitMs + jitterMs, remainingMs)));
  }
}
