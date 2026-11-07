import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { normalizeRussianPhone } from "@/lib/phone";
import { prisma } from "@/lib/prisma";

const API_URL = "https://api.moysklad.ru/api/remap/1.2";
const API_CIRCUIT_ID = "moysklad-user-api";

type MoyskladMeta = {
  href: string;
  type: string;
  mediaType: "application/json";
};

type MoyskladList<T> = {
  rows: T[];
};

type MoyskladProduct = {
  id: string;
  name: string;
  code?: string;
  archived?: boolean;
};

type MoyskladCurrentStockRow = {
  assortmentId?: string;
  freeStock?: number;
};

type MoyskladEntity = {
  id: string;
  meta: { href: string };
};

export type MoyskladOrderState = {
  id: string;
  name: string;
  stateType: string | null;
};

type MoyskladApiError = {
  errors?: { error?: string; code?: number }[];
};

type RequestCacheEntry = { expiresAt: number; value: unknown };

const successfulGetCache = new Map<string, RequestCacheEntry>();
const failedRequestCache = new Map<string, RequestCacheEntry>();
const inFlightRequests = new Map<string, Promise<unknown>>();
const FAILED_REQUEST_COOLDOWN_MS = 60_000;
const DEFAULT_API_PAUSE_MS = 60_000;
const MAX_PARALLEL_API_REQUESTS = 4;
const API_BUDGET_WINDOW_MS = 3_000;
const API_REQUEST_LEASE_MS = 30_000;
// Reserve 15 units from the documented 45-unit window for safety.
const API_BUDGET_UNITS = 30;
const MAX_ENTITY_PUTS_PER_MINUTE = 50;
const ENTITY_PUT_WINDOW_MS = 60_000;
let apiPauseUntil = 0;
let apiPauseError: MoyskladError | null = null;
let apiProbeInFlight = false;

export class MoyskladError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly suppressed = false,
    readonly cooldownMs?: number,
    readonly code?: number,
  ) {
    super(message);
    this.name = "MoyskladError";
  }
}

function requiredSetting(name: string) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new MoyskladError(`Не задана настройка ${name}.`);
  }
  return value;
}

export function moyskladIsConfigured() {
  return Boolean(
    process.env.MOYSKLAD_TOKEN?.trim() &&
      process.env.MOYSKLAD_ORGANIZATION_ID?.trim() &&
      process.env.MOYSKLAD_STORE_ID?.trim(),
  );
}

function requestKey(path: string, init: RequestInit, method: string) {
  const body = typeof init.body === "string" ? init.body : "";
  return createHash("sha256")
    .update(method)
    .update("\0")
    .update(path)
    .update("\0")
    .update(body)
    .digest("hex");
}

function trimCache(cache: Map<string, RequestCacheEntry>) {
  if (cache.size <= 1_000) return;
  const now = Date.now();
  for (const [key, entry] of cache) {
    if (entry.expiresAt <= now) cache.delete(key);
  }
  while (cache.size > 1_000) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

function entityPutKey(path: string) {
  const segments = path.split("?", 1)[0].split("/").filter(Boolean);
  return segments.length >= 3 ? `/${segments.slice(0, 3).join("/")}` : path;
}

async function acquireApiSlot(path: string, method: string) {
  // Stock reports cost 5 units; other user-token requests are budgeted at 4.
  const units = path.startsWith("/report/stock/all/") ? 5 : 4;
  const putEntity = method === "PUT" ? entityPutKey(path) : null;
  while (true) {
    const now = Date.now();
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
      const [usage] = await tx.$queryRaw<{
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
      const canAcquire =
        Number(usage.activeRequests) < MAX_PARALLEL_API_REQUESTS &&
        Number(usage.usedUnits) + units <= API_BUDGET_UNITS &&
        (putEntity === null || Number(usage.entityPuts) < MAX_ENTITY_PUTS_PER_MINUTE);

      if (canAcquire) {
        await tx.moyskladApiRequest.create({
          data: { id, requestedAt: currentTime, expiresAt, units, putEntity },
        });
        return { acquired: true, waitMs: 0 };
      }

      const releaseTimes: number[] = [];
      if (Number(usage.activeRequests) >= MAX_PARALLEL_API_REQUESTS && usage.earliestLease) {
        releaseTimes.push(usage.earliestLease.getTime());
      }
      if (Number(usage.usedUnits) + units > API_BUDGET_UNITS && usage.oldestRequest) {
        releaseTimes.push(usage.oldestRequest.getTime() + API_BUDGET_WINDOW_MS + 1);
      }
      if (
        putEntity !== null &&
        Number(usage.entityPuts) >= MAX_ENTITY_PUTS_PER_MINUTE &&
        usage.oldestEntityPut
      ) {
        releaseTimes.push(usage.oldestEntityPut.getTime() + ENTITY_PUT_WINDOW_MS + 1);
      }
      const waitUntil = releaseTimes.length ? Math.max(...releaseTimes) : now + 100;
      return { acquired: false, waitMs: Math.max(25, waitUntil - now) };
    });

    if (result.acquired) {
      return () =>
        prisma.moyskladApiRequest.updateMany({
          where: { id },
          data: { expiresAt: new Date() },
        }).catch(() => undefined);
    }
    const jitterMs = Math.floor(Math.random() * 50);
    await new Promise((resolve) => setTimeout(resolve, result.waitMs + jitterMs));
  }
}

async function getPersistentRequestFailure(key: string) {
  const failure = await prisma.moyskladApiFailure.findUnique({ where: { id: key } });
  if (!failure) return null;
  if (failure.blockedUntil <= new Date()) {
    await prisma.moyskladApiFailure.deleteMany({ where: { id: key } });
    return null;
  }
  return new MoyskladError(
    failure.message,
    failure.status ?? undefined,
    true,
    failure.blockedUntil.getTime() - Date.now(),
    failure.code ?? undefined,
  );
}

async function persistRequestFailure(key: string, error: MoyskladError) {
  const now = new Date();
  await prisma.moyskladApiFailure.upsert({
    where: { id: key },
    create: {
      id: key,
      status: error.status ?? null,
      code: error.code ?? null,
      message: error.message.slice(0, 255),
      blockedUntil: new Date(now.getTime() + FAILED_REQUEST_COOLDOWN_MS),
    },
    update: {
      status: error.status ?? null,
      code: error.code ?? null,
      message: error.message.slice(0, 255),
      blockedUntil: new Date(now.getTime() + FAILED_REQUEST_COOLDOWN_MS),
    },
  });
  await prisma.moyskladApiFailure.deleteMany({ where: { blockedUntil: { lte: now } } });
}

function getRetryDelay(response: Response) {
  const retryAfter = response.headers.get("Retry-After");
  const retryAfterMs = response.headers.get("X-Lognex-Retry-After");
  const resetMs = response.headers.get("X-Lognex-Reset");
  const candidates = [
    retryAfter && Number.isFinite(Number(retryAfter))
      ? Number(retryAfter) * 1_000
      : retryAfter
        ? Math.max(0, Date.parse(retryAfter) - Date.now())
        : 0,
    retryAfterMs ? Number(retryAfterMs) : 0,
    resetMs ? Number(resetMs) : 0,
  ].filter((value) => Number.isFinite(value) && value > 0);
  return Math.max(DEFAULT_API_PAUSE_MS, ...candidates);
}

function pausedApiError() {
  if (apiPauseError) {
    return new MoyskladError(
      apiPauseError.message,
      apiPauseError.status,
      true,
      apiPauseError.cooldownMs,
      apiPauseError.code,
    );
  }
  return new MoyskladError(
    "Запрос к МойСклад временно приостановлен после предыдущей ошибки.",
    503,
    true,
  );
}

async function acquirePersistentProbe() {
  const state = await prisma.moyskladApiCircuit.findUnique({
    where: { id: API_CIRCUIT_ID },
  });
  if (!state?.blockedUntil) {
    if (apiPauseError && apiPauseUntil <= Date.now()) {
      apiPauseError = null;
      apiPauseUntil = 0;
      apiProbeInFlight = false;
    }
    return false;
  }

  const now = new Date();
  apiPauseError = new MoyskladError(
    state.lastMessage ?? "Доступ к API МойСклад временно приостановлен после ошибки.",
    state.lastStatus ?? 403,
    false,
    undefined,
    state.lastCode ?? undefined,
  );
  if (state.blockedUntil > now) {
    apiPauseUntil = state.blockedUntil.getTime();
    throw pausedApiError();
  }
  if (state.probeUntil && state.probeUntil > now) {
    apiPauseUntil = state.probeUntil.getTime();
    throw pausedApiError();
  }

  const probeUntil = new Date(now.getTime() + DEFAULT_API_PAUSE_MS);
  const claimed = await prisma.moyskladApiCircuit.updateMany({
    where: {
      id: API_CIRCUIT_ID,
      blockedUntil: state.blockedUntil,
      OR: [{ probeUntil: null }, { probeUntil: { lte: now } }],
    },
    data: { probeUntil },
  });
  if (claimed.count !== 1) {
    apiPauseUntil = probeUntil.getTime();
    throw pausedApiError();
  }
  apiPauseUntil = 0;
  apiProbeInFlight = true;
  return true;
}

async function persistApiPause(error: MoyskladError) {
  const blockedUntil = new Date(
    Date.now() + (error.cooldownMs ?? DEFAULT_API_PAUSE_MS),
  );
  await prisma.moyskladApiCircuit.upsert({
    where: { id: API_CIRCUIT_ID },
    create: {
      id: API_CIRCUIT_ID,
      blockedUntil,
      probeUntil: null,
      lastStatus: error.status ?? null,
      lastCode: error.code ?? null,
      lastMessage: error.message.slice(0, 255),
      updatedAt: new Date(),
    },
    update: {
      blockedUntil,
      probeUntil: null,
      lastStatus: error.status ?? null,
      lastCode: error.code ?? null,
      lastMessage: error.message.slice(0, 255),
    },
  }).catch(() => undefined);
}

async function clearPersistentPause() {
  await prisma.moyskladApiCircuit.updateMany({
    where: { id: API_CIRCUIT_ID },
    data: {
      blockedUntil: null,
      probeUntil: null,
      lastStatus: null,
      lastCode: null,
      lastMessage: null,
    },
  }).catch(() => undefined);
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  options: { cacheTtlMs?: number } = {},
): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const key = requestKey(path, init, method);
  const now = Date.now();
  const success = successfulGetCache.get(key);
  if (success && success.expiresAt > now) return success.value as T;
  if (success) successfulGetCache.delete(key);

  const failed = failedRequestCache.get(key);
  if (failed && failed.expiresAt > now) {
    const error = failed.value as MoyskladError;
    throw new MoyskladError(error.message, error.status, true, error.cooldownMs, error.code);
  }
  if (failed) failedRequestCache.delete(key);

  const persistentFailure = await getPersistentRequestFailure(key);
  if (persistentFailure) {
    failedRequestCache.set(key, {
      expiresAt: Date.now() + (persistentFailure.cooldownMs ?? FAILED_REQUEST_COOLDOWN_MS),
      value: persistentFailure,
    });
    throw persistentFailure;
  }

  const inFlight = inFlightRequests.get(key);
  if (inFlight) return (await inFlight) as T;

  const task = (async () => {
    let isProbe = false;
    if (apiPauseUntil > Date.now()) throw pausedApiError();
    const releaseApiSlot = await acquireApiSlot(path, method);

    try {
      if (apiPauseUntil > Date.now()) throw pausedApiError();
      isProbe = await acquirePersistentProbe();
      if (!isProbe && apiPauseError) {
        if (apiProbeInFlight) throw pausedApiError();
        apiProbeInFlight = true;
        isProbe = true;
      }
      const result = await performRequest<T>(path, init);
      if (isProbe) {
        await clearPersistentPause();
        apiPauseUntil = 0;
        apiPauseError = null;
      }
      const ttl = method === "GET" ? (options.cacheTtlMs ?? 0) : 0;
      if (ttl > 0) {
        successfulGetCache.set(key, { expiresAt: Date.now() + ttl, value: result });
        trimCache(successfulGetCache);
      }
      await prisma.moyskladApiFailure.deleteMany({ where: { id: key } }).catch(() => undefined);
      return result;
    } catch (error) {
      const requestError =
        error instanceof MoyskladError
          ? error
          : new MoyskladError(
              error instanceof Error ? error.message : "Не удалось выполнить запрос к МойСклад.",
            );
      failedRequestCache.set(key, {
        expiresAt: Date.now() + FAILED_REQUEST_COOLDOWN_MS,
        value: requestError,
      });
      trimCache(failedRequestCache);
      if (!requestError.suppressed) {
        await persistRequestFailure(key, requestError).catch(() => undefined);
      }
      const shouldPauseIntegration =
        requestError.status === 401 ||
        requestError.status === 429 ||
        (requestError.status === 403 && requestError.code === 1061);
      if (!requestError.suppressed && shouldPauseIntegration) {
        apiPauseError = requestError;
        apiPauseUntil = Date.now() + (requestError.cooldownMs ?? DEFAULT_API_PAUSE_MS);
        await persistApiPause(requestError);
      } else if (isProbe) {
        await clearPersistentPause();
        apiPauseError = null;
        apiPauseUntil = 0;
      }
      throw requestError;
    } finally {
      if (isProbe) apiProbeInFlight = false;
      releaseApiSlot();
    }
  })();

  inFlightRequests.set(key, task);
  try {
    return (await task) as T;
  } finally {
    if (inFlightRequests.get(key) === task) inFlightRequests.delete(key);
  }
}

async function performRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = requiredSetting("MOYSKLAD_TOKEN");
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Accept", "application/json;charset=utf-8");
  headers.set("Accept-Encoding", "gzip");
  if (init.body) headers.set("Content-Type", "application/json");

  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const responseText = await response.text();
  let result: unknown;
  try {
    result = responseText ? JSON.parse(responseText) : {};
  } catch {
    throw new MoyskladError("МойСклад вернул ответ в неизвестном формате.", response.status);
  }

  if (!response.ok) {
    const body = result as MoyskladApiError;
    const message = body.errors?.[0]?.error;
    throw new MoyskladError(
      message
        ? `МойСклад: ${message}`
        : `МойСклад отклонил запрос (HTTP ${response.status}).`,
      response.status,
      false,
      response.status === 429 ? getRetryDelay(response) : undefined,
      body.errors?.[0]?.code,
    );
  }

  return result as T;
}

function entityMeta(type: string, id: string): MoyskladMeta {
  return {
    href: `${API_URL}/entity/${type}/${encodeURIComponent(id)}`,
    type,
    mediaType: "application/json",
  };
}

export async function searchMoyskladProducts(query: string) {
  const params = new URLSearchParams({
    limit: "100",
    search: query,
    filter: "archived=false",
  });
  const result = await request<MoyskladList<MoyskladProduct>>(
    `/entity/product?${params.toString()}`,
  );
  if (!Array.isArray(result.rows)) {
    throw new MoyskladError("МойСклад вернул некорректный список товаров.");
  }
  return result.rows.map((product) => ({
    id: product.id,
    name: product.name,
    code: product.code ?? "",
  }));
}

export async function getMoyskladProduct(id: string) {
  const product = await request<MoyskladProduct>(`/entity/product/${encodeURIComponent(id)}`);
  return {
    id: product.id,
    name: product.name,
    code: product.code ?? "",
  };
}

export async function getMoyskladAvailableStock(
  assortmentIds: string[],
  options: { cacheTtlMs?: number } = {},
) {
  const stock = new Map<string, number>();
  if (assortmentIds.length === 0) return stock;

  if (
    !process.env.MOYSKLAD_TOKEN?.trim() ||
    !process.env.MOYSKLAD_STORE_ID?.trim()
  ) {
    throw new MoyskladError(
      "Для проверки остатков не заданы MOYSKLAD_TOKEN и MOYSKLAD_STORE_ID.",
    );
  }

  const assortmentSet = new Set(assortmentIds);
  const storeId = requiredSetting("MOYSKLAD_STORE_ID");
  const params = new URLSearchParams({
    filter: `storeId=${storeId}`,
    stockType: "freeStock",
  });
  const result = await request<MoyskladCurrentStockRow[]>(
    `/report/stock/all/current?${params.toString()}`,
    {},
    options,
  );
  if (!Array.isArray(result)) {
    throw new MoyskladError("МойСклад вернул некорректные данные об остатках.");
  }

  for (const row of result) {
    if (!row.assortmentId || !assortmentSet.has(row.assortmentId)) continue;
    if (typeof row.freeStock !== "number" || !Number.isFinite(row.freeStock)) {
      throw new MoyskladError("МойСклад вернул некорректное количество товара.");
    }
    stock.set(row.assortmentId, Math.max(0, row.freeStock));
  }

  return stock;
}

function normalizePhone(phone: string) {
  return phone.replace(/\D/g, "");
}

async function findOrCreateCounterparty(name: string | null, phone: string) {
  const canonicalPhone = normalizeRussianPhone(phone);
  if (!canonicalPhone) {
    throw new MoyskladError("Для заказа нужен корректный российский номер телефона.");
  }

  const params = new URLSearchParams({
    filter: `phone=${canonicalPhone}`,
    limit: "100",
  });
  const result = await request<MoyskladList<MoyskladEntity & { phone?: string }>>(
    `/entity/counterparty?${params.toString()}`,
  );
  const matches = result.rows.filter(
    (counterparty) =>
      typeof counterparty.phone === "string" &&
      normalizePhone(counterparty.phone) === normalizePhone(canonicalPhone),
  );
  if (matches.length > 1) {
    throw new MoyskladError(
      "В МойСклад найдено несколько покупателей с этим телефоном. Проверьте карточки контрагентов.",
    );
  }
  if (matches[0]) return matches[0];

  return request<MoyskladEntity>("/entity/counterparty", {
    method: "POST",
    body: JSON.stringify({
      companyType: "individual",
      name: name?.trim() || canonicalPhone,
      phone: canonicalPhone,
    }),
  });
}

export async function findMoyskladCustomerOrder(externalCode: string) {
  const params = new URLSearchParams({
    filter: `externalCode=${externalCode}`,
    limit: "100",
  });
  const result = await request<MoyskladList<MoyskladEntity>>(
    `/entity/customerorder?${params.toString()}`,
  );
  if (result.rows.length > 1) {
    throw new MoyskladError(
      "В МойСклад найдено несколько заказов с одним внешним кодом.",
    );
  }
  return result.rows[0] ?? null;
}

export async function getMoyskladCustomerOrderStatus(orderId: string) {
  try {
    const order = await request<{
      state?: { name?: string; stateType?: string };
    }>(
      `/entity/customerorder/${encodeURIComponent(orderId)}?expand=state`,
    );
    if (typeof order.state?.name !== "string" || !order.state.name) {
      throw new MoyskladError(
        "МойСклад не вернул статус заказа покупателя.",
      );
    }
    return {
      name: order.state.name,
      type:
        typeof order.state.stateType === "string"
          ? order.state.stateType
          : null,
    };
  } catch (error) {
    if (error instanceof MoyskladError && error.status === 404) {
      return { name: "Удален", type: "Unsuccessful" };
    }
    throw error;
  }
}

export async function getMoyskladCustomerOrderStates() {
  const metadata = await request<{
    states?: {
      id?: string;
      name?: string;
      stateType?: string;
      meta?: { href?: string };
    }[];
  }>("/entity/customerorder/metadata");
  if (!Array.isArray(metadata.states)) {
    throw new MoyskladError("МойСклад не вернул статусы заказов.");
  }

  return metadata.states.map((state) => {
    const id =
      typeof state.id === "string"
        ? state.id
        : state.meta?.href?.split("/").pop();
    if (!id || typeof state.name !== "string" || !state.name) {
      throw new MoyskladError("МойСклад вернул некорректный статус заказа.");
    }
    return {
      id,
      name: state.name,
      stateType: typeof state.stateType === "string" ? state.stateType : null,
    };
  });
}

export async function setMoyskladCustomerOrderState(
  orderId: string,
  stateId: string,
  releaseReserve: boolean,
) {
  const encodedOrderId = encodeURIComponent(orderId);
  const releasedPositions: { id: string; reserve: number }[] = [];

  if (releaseReserve) {
    const positions = await request<
      MoyskladList<{ id?: string; reserve?: number }>
    >(`/entity/customerorder/${encodedOrderId}/positions`);
    if (!Array.isArray(positions.rows)) {
      throw new MoyskladError("МойСклад не вернул позиции заказа.");
    }

    try {
      for (const position of positions.rows) {
        if (typeof position.id !== "string" || !position.id) {
          throw new MoyskladError(
            "МойСклад вернул позицию заказа без идентификатора.",
          );
        }
        if (
          typeof position.reserve !== "number" ||
          !Number.isFinite(position.reserve)
        ) {
          throw new MoyskladError(
            "МойСклад вернул некорректное значение резерва заказа.",
          );
        }
        if (position.reserve <= 0) continue;

        await request(
          `/entity/customerorder/${encodedOrderId}/positions/${encodeURIComponent(position.id)}`,
          {
            method: "PUT",
            body: JSON.stringify({ reserve: 0 }),
          },
        );
        releasedPositions.push({ id: position.id, reserve: position.reserve });
      }
    } catch (error) {
      try {
        await Promise.all(
          releasedPositions.map((position) =>
            request(
              `/entity/customerorder/${encodedOrderId}/positions/${encodeURIComponent(position.id)}`,
              {
                method: "PUT",
                body: JSON.stringify({ reserve: position.reserve }),
              },
            ),
          ),
        );
      } catch (restoreError) {
        console.error(
          `Не удалось восстановить резерв заказа МойСклад ${orderId} после ошибки снятия резерва.`,
          restoreError,
        );
        throw new MoyskladError(
          "Не удалось полностью снять резерв и восстановить изменения. Проверьте заказ в МойСклад.",
        );
      }
      throw error;
    }
  }

  try {
    await request(`/entity/customerorder/${encodedOrderId}`, {
      method: "PUT",
      body: JSON.stringify({
        state: {
          meta: {
            href: `${API_URL}/entity/customerorder/metadata/states/${encodeURIComponent(stateId)}`,
            type: "state",
            mediaType: "application/json",
          },
        },
      }),
    });
  } catch (error) {
    if (releasedPositions.length > 0) {
      try {
        await Promise.all(
          releasedPositions.map((position) =>
            request(
              `/entity/customerorder/${encodedOrderId}/positions/${encodeURIComponent(position.id)}`,
              {
                method: "PUT",
                body: JSON.stringify({ reserve: position.reserve }),
              },
            ),
          ),
        );
      } catch (restoreError) {
        console.error(
          `Не удалось восстановить резерв заказа МойСклад ${orderId} после ошибки смены статуса.`,
          restoreError,
        );
        throw new MoyskladError(
          "Не удалось изменить статус заказа и восстановить резерв. Проверьте заказ в МойСклад.",
        );
      }
    }
    throw error;
  }

  return getMoyskladCustomerOrderStatus(orderId);
}

export async function createMoyskladCustomerOrder({
  externalCode,
  localOrderId,
  contactName,
  phoneNumber,
  items,
}: {
  externalCode: string;
  localOrderId: string;
  contactName: string | null;
  phoneNumber: string;
  items: {
    assortmentId: string;
    quantity: number;
    unitPrice: number;
  }[];
}) {
  const organizationId = requiredSetting("MOYSKLAD_ORGANIZATION_ID");
  const storeId = requiredSetting("MOYSKLAD_STORE_ID");
  const counterparty = await findOrCreateCounterparty(contactName, phoneNumber);

  return request<MoyskladEntity>("/entity/customerorder", {
    method: "POST",
    body: JSON.stringify({
      name: `WEB-${localOrderId.slice(-8).toUpperCase()}`,
      externalCode,
      description: `Заказ с сайта, номер ${localOrderId}`,
      organization: { meta: entityMeta("organization", organizationId) },
      store: { meta: entityMeta("store", storeId) },
      agent: { meta: counterparty.meta },
      positions: {
        rows: items.map((item) => ({
          quantity: item.quantity,
          price: item.unitPrice * 100,
          reserve: item.quantity,
          assortment: {
            meta: entityMeta("product", item.assortmentId),
          },
        })),
      },
    }),
  });
}
