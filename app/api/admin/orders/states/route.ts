import { NextResponse } from "next/server";
import { authorizeStaff } from "@/lib/admin-auth";
import {
  getMoyskladCustomerOrderStates,
  MoyskladError,
} from "@/lib/moysklad";
import { prisma } from "@/lib/prisma";
import { getCachedMoyskladCustomerOrderStates } from "@/lib/moysklad-sync";

export async function GET() {
  const access = await authorizeStaff();
  if (!access.authorized) return access.response;

  try {
    const cached = await getCachedMoyskladCustomerOrderStates();
    if (cached) {
      return NextResponse.json(cached, {
        headers: { "Cache-Control": "no-store" },
      });
    }

    const states = await getMoyskladCustomerOrderStates();
    const now = new Date();
    await prisma.moyskladSyncTask.upsert({
      where: { id: "order-states" },
      create: {
        id: "order-states",
        nextRunAt: new Date(now.getTime() + 5 * 60_000),
        lastAttemptAt: now,
        lastSuccessAt: now,
        payload: states,
        updatedAt: now,
      },
      update: { lastAttemptAt: now, lastSuccessAt: now, lastError: null, payload: states },
    });
    return NextResponse.json(states, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (!(error instanceof MoyskladError && error.suppressed)) {
      console.error("Не удалось загрузить статусы заказов МойСклад.", error);
    }
    return NextResponse.json(
      {
        error:
          error instanceof MoyskladError
            ? error.message
            : "Не удалось загрузить статусы заказов из МойСклад.",
      },
      { status: error instanceof MoyskladError ? 502 : 500 },
    );
  }
}
