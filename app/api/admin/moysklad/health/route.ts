import { NextResponse } from "next/server";
import { authorizeStaff } from "@/lib/admin-auth";
import { moyskladIsConfigured } from "@/lib/moysklad";
import { prisma } from "@/lib/prisma";

const STOCK_STALE_AFTER_MS = 5 * 60_000;

export async function GET() {
  const access = await authorizeStaff();
  if (!access.authorized) return access.response;

  try {
    const storeId = process.env.MOYSKLAD_STORE_ID?.trim();
    const [latestSnapshot, stockSync, statusSync, expirationSync, circuit] = await Promise.all([
      storeId
        ? prisma.moyskladStockSnapshot.findFirst({
            where: { storeId },
            orderBy: { fetchedAt: "desc" },
            select: { fetchedAt: true },
          })
        : null,
      prisma.moyskladSyncTask.findUnique({
        where: { id: "stock" },
        select: { lastAttemptAt: true, lastSuccessAt: true, lastError: true },
      }),
      prisma.moyskladSyncTask.findUnique({
        where: { id: "order-statuses" },
        select: { lastAttemptAt: true, lastSuccessAt: true, lastError: true },
      }),
      prisma.moyskladSyncTask.findUnique({
        where: { id: "order-expiration" },
        select: { lastAttemptAt: true, lastSuccessAt: true, lastError: true },
      }),
      prisma.moyskladApiCircuit.findUnique({
        where: { id: "moysklad-user-api" },
        select: { blockedUntil: true, lastStatus: true, lastCode: true, lastMessage: true },
      }),
    ]);

    const now = Date.now();
    const snapshotAt = latestSnapshot?.fetchedAt ?? null;
    const stockAgeMs = snapshotAt ? now - snapshotAt.getTime() : null;
    const pausedUntil = circuit?.blockedUntil ?? null;
    const apiPaused = Boolean(pausedUntil && pausedUntil.getTime() > now);
    const stockFresh = stockAgeMs !== null && stockAgeMs <= STOCK_STALE_AFTER_MS;
    const status = !moyskladIsConfigured()
      ? "not_configured"
      : apiPaused || stockSync?.lastError || statusSync?.lastError || expirationSync?.lastError || !stockFresh
        ? "problem"
        : "ok";

    return NextResponse.json(
      {
        status,
        stock: {
          fetchedAt: snapshotAt?.toISOString() ?? null,
          ageSeconds: stockAgeMs === null ? null : Math.max(0, Math.floor(stockAgeMs / 1000)),
          fresh: stockFresh,
          lastAttemptAt: stockSync?.lastAttemptAt?.toISOString() ?? null,
          lastSuccessAt: stockSync?.lastSuccessAt?.toISOString() ?? null,
          error: stockSync?.lastError ?? null,
        },
        orderStatuses: {
          lastAttemptAt: statusSync?.lastAttemptAt?.toISOString() ?? null,
          lastSuccessAt: statusSync?.lastSuccessAt?.toISOString() ?? null,
          error: statusSync?.lastError ?? null,
        },
        orderExpiration: {
          lastAttemptAt: expirationSync?.lastAttemptAt?.toISOString() ?? null,
          lastSuccessAt: expirationSync?.lastSuccessAt?.toISOString() ?? null,
          error: expirationSync?.lastError ?? null,
        },
        api: {
          pausedUntil: pausedUntil?.toISOString() ?? null,
          lastStatus: circuit?.lastStatus ?? null,
          lastCode: circuit?.lastCode ?? null,
          message: circuit?.lastMessage ?? null,
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Failed to read MoySklad health for admin panel.", error);
    return NextResponse.json({ error: "Не удалось получить состояние синхронизации." }, { status: 500 });
  }
}
