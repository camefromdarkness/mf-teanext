import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { authorizeStaff } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";

const PAGE_SIZE = 30;
const ORDER_STATUSES = ["PENDING", "PAID", "REJECTED"] as const;

export async function GET(request: Request) {
  const access = await authorizeStaff();
  if (!access.authorized) return access.response;

  try {
    const searchParams = new URL(request.url).searchParams;
    const rawPage = searchParams.get("page") ?? "1";
    const rawStatus = searchParams.get("status") ?? "all";
    const rawSync = searchParams.get("sync") ?? "all";
    const query = (searchParams.get("q") ?? "").trim();

    if (!/^[1-9]\\d*$/.test(rawPage) || !Number.isSafeInteger(Number(rawPage))) {
      return NextResponse.json({ error: "Некорректный номер страницы." }, { status: 400 });
    }
    if (rawStatus !== "all" && !ORDER_STATUSES.includes(rawStatus as (typeof ORDER_STATUSES)[number])) {
      return NextResponse.json({ error: "Некорректный фильтр статуса." }, { status: 400 });
    }
    if (rawSync !== "all" && rawSync !== "synced" && rawSync !== "unsynced") {
      return NextResponse.json({ error: "Некорректный фильтр синхронизации." }, { status: 400 });
    }
    if (query.length > 100) {
      return NextResponse.json({ error: "Поисковый запрос слишком длинный." }, { status: 400 });
    }

    const where: Prisma.OrderWhereInput = {
      ...(rawStatus !== "all" ? { status: rawStatus as (typeof ORDER_STATUSES)[number] } : {}),
      ...(rawSync === "synced"
        ? { moyskladOrderId: { not: null } }
        : rawSync === "unsynced"
          ? { moyskladOrderId: null }
          : {}),
      ...(query
        ? {
            OR: [
              { id: { contains: query, mode: "insensitive" } },
              { id: { endsWith: query, mode: "insensitive" } },
              { contactName: { contains: query, mode: "insensitive" } },
              { phoneNumber: { contains: query } },
            ],
          }
        : {}),
    };

    const requestedPage = Number(rawPage);
    const total = await prisma.order.count({ where });
    const totalPages = Math.ceil(total / PAGE_SIZE);
    const page = Math.min(requestedPage, Math.max(totalPages, 1));
    const orders = await prisma.order.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        contactName: true,
        phoneNumber: true,
        status: true,
        total: true,
        createdAt: true,
        moyskladOrderId: true,
        moyskladStatus: true,
        moyskladStatusType: true,
        items: {
          select: {
            id: true,
            teaName: true,
            teaUnit: true,
            quantity: true,
            unitPrice: true,
          },
        },
      },
    });

    const statusSync = await prisma.moyskladSyncTask.findUnique({
      where: { id: "order-statuses" },
      select: { lastError: true },
    });

    return NextResponse.json(
      {
        orders,
        page,
        pageSize: PAGE_SIZE,
        total,
        totalPages,
      },
      {
        headers: {
          "Cache-Control": "no-store",
          "X-Moysklad-Status-Sync": statusSync?.lastError ? "failed" : "ok",
        },
      },
    );
  } catch (error) {
    console.error("Не удалось загрузить заказы для админ-панели.", error);
    return NextResponse.json(
      {
        error: "Не удалось загрузить заказы.",
      },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request) {
  const access = await authorizeStaff(["ADMIN", "SUPER_ADMIN"]);
  if (!access.authorized) return access.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Некорректный запрос." }, { status: 400 });
  }
  if (
    typeof body !== "object" ||
    body === null ||
    !("id" in body) ||
    typeof body.id !== "string" ||
    body.id.length < 1 ||
    body.id.length > 100
  ) {
    return NextResponse.json(
      { error: "Некорректный идентификатор заказа." },
      { status: 400 },
    );
  }

  try {
    await prisma.order.delete({ where: { id: body.id } });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    ) {
      return NextResponse.json({ error: "Заказ не найден." }, { status: 404 });
    }
    console.error("Не удалось удалить локальную запись заказа.", error);
    return NextResponse.json(
      { error: "Не удалось удалить запись заказа." },
      { status: 500 },
    );
  }
}
