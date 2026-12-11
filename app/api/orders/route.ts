import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import {
  createMoyskladCustomerOrder,
  findMoyskladCustomerOrder,
  getMoyskladAvailableStock,
  moyskladIsConfigured,
  MoyskladError,
} from "@/lib/moysklad";
import { normalizeRussianPhone } from "@/lib/phone";
import { prisma } from "@/lib/prisma";
import { getMoyskladGramPriceRows } from "@/lib/tea-pricing";
import {
  LEGAL_DOCUMENTS_VERSION,
  PERSONAL_DATA_CONSENT_VERSION,
} from "@/lib/legal-consent";

type CartItemInput = {
  id: number;
  quantity: number;
  weightGrams?: number;
};

function isCartItemInput(value: unknown): value is CartItemInput {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    Number.isSafeInteger(value.id) &&
    "quantity" in value &&
    Number.isInteger(value.quantity) &&
    (value.quantity as number) >= 1 &&
    (value.quantity as number) <= 99 &&
    (!("weightGrams" in value) ||
      (Number.isSafeInteger(value.weightGrams) &&
        (value.weightGrams as number) >= 1 &&
        (value.weightGrams as number) <= 10_000))
  );
}

function cartMatchesOrder(
  items: CartItemInput[],
  orderItems: {
    teaId: number | null;
    weightGrams: number | null;
    quantity: number;
  }[],
) {
  if (orderItems.some((item) => item.teaId === null)) return false;
  const requested = [...items].sort(
    (a, b) => a.id - b.id || (a.weightGrams ?? 0) - (b.weightGrams ?? 0),
  );
  const saved = [...orderItems]
    .map((item) => ({
      id: item.teaId as number,
      weightGrams: item.weightGrams ?? undefined,
      quantity: item.quantity,
    }))
    .sort(
      (a, b) => a.id - b.id || (a.weightGrams ?? 0) - (b.weightGrams ?? 0),
    );
  return (
    requested.length === saved.length &&
    requested.every(
      (item, index) =>
        item.id === saved[index].id &&
        item.weightGrams === saved[index].weightGrams &&
        item.quantity === saved[index].quantity,
    )
  );
}

function validateAvailableStock(
  items: { assortmentId: string; quantity: number }[],
  stock: Map<string, number>,
) {
  const requiredByAssortment = new Map<string, number>();
  for (const item of items) {
    requiredByAssortment.set(
      item.assortmentId,
      (requiredByAssortment.get(item.assortmentId) ?? 0) + item.quantity,
    );
  }
  for (const [assortmentId, required] of requiredByAssortment) {
    const available = stock.get(assortmentId) ?? 0;
    if (required > available + 1e-8) {
      throw new StockChangedError(
        "Остаток одного из товаров изменился. Обновите каталог и проверьте корзину.",
        stock,
      );
    }
  }
}

class PendingOrderLimitError extends Error {}
class StockChangedError extends MoyskladError {
  constructor(message: string, readonly latestStock?: Map<string, number>) {
    super(message, 409);
  }
}
class CheckoutBusyError extends Error {}

const MAX_PENDING_ORDERS_PER_USER = 3;
const MAX_PRECHECK_SNAPSHOT_AGE_MS = 5 * 60_000;

function orderResponse(order: {
  id: string;
  total: number;
  contactName: string | null;
  phoneNumber: string;
  items: {
    teaName: string;
    teaUnit: string;
    quantity: number;
    unitPrice: number;
  }[];
}) {
  return {
    orderId: order.id,
    total: order.total,
    name: order.contactName,
    phoneNumber: order.phoneNumber,
    items: order.items.map((item) => ({
      name: item.teaName,
      unit: item.teaUnit,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
    })),
  };
}

export async function POST(request: Request) {
  const session = await auth();
  const userId = session?.user?.id ?? null;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Некорректный запрос." }, { status: 400 });
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("items" in body) ||
    !Array.isArray(body.items) ||
    body.items.length < 1 ||
    body.items.length > 30 ||
    !("checkoutKey" in body) ||
    typeof body.checkoutKey !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      body.checkoutKey,
    )
  ) {
    return NextResponse.json(
      { error: "Корзина пуста или содержит некорректные данные." },
      { status: 400 },
    );
  }

  const items = body.items;
  if (!items.every(isCartItemInput)) {
    return NextResponse.json(
      { error: "Проверьте товары и их количество в корзине." },
      { status: 400 },
    );
  }

  if (
    new Set(
      items.map((item) => `${item.id}:${item.weightGrams ?? "unit"}`),
    ).size !== items.length
  ) {
    return NextResponse.json(
      { error: "В корзине есть повторяющиеся товары. Обновите страницу." },
      { status: 400 },
    );
  }

  const checkoutKey = body.checkoutKey;

  if (!moyskladIsConfigured()) {
    return NextResponse.json(
      {
        error:
          "Интеграция с МойСклад не настроена. Обратитесь к администратору магазина.",
        code: "MOYSKLAD_NOT_CONFIGURED",
      },
      { status: 503 },
    );
  }

  let phoneNumber = "";
  try {
    let contactName: string | null;
    let legalDocsAcknowledgedAt: Date;
    let personalDataConsentAt: Date;
    if (userId) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          name: true,
          phoneNumber: true,
          legalDocsVersion: true,
          legalDocsAcknowledgedAt: true,
          personalDataConsentVersion: true,
          personalDataConsentAt: true,
        },
      });
      if (!user) {
        return NextResponse.json(
          { error: "Аккаунт не найден. Войдите снова.", code: "AUTH_REQUIRED" },
          { status: 401 },
        );
      }
      if (!user.phoneNumber) {
        return NextResponse.json(
          {
            error: "Добавьте номер телефона в профиле — он нужен для связи по заказу.",
            code: "PROFILE_REQUIRED",
          },
          { status: 409 },
        );
      }
      if (
        user.legalDocsVersion !== LEGAL_DOCUMENTS_VERSION ||
        user.personalDataConsentVersion !== PERSONAL_DATA_CONSENT_VERSION ||
        !user.legalDocsAcknowledgedAt ||
        !user.personalDataConsentAt
      ) {
        return NextResponse.json(
          {
            error:
              "Перед оформлением заказа подтвердите ознакомление с условиями и согласие на обработку данных в профиле.",
            code: "LEGAL_ACCEPTANCE_REQUIRED",
          },
          { status: 409 },
        );
      }
      contactName = user.name;
      phoneNumber = normalizeRussianPhone(user.phoneNumber) ?? "";
      legalDocsAcknowledgedAt = user.legalDocsAcknowledgedAt;
      personalDataConsentAt = user.personalDataConsentAt;
      if (!phoneNumber) {
        return NextResponse.json(
          {
            error:
              "Обновите номер телефона в профиле. Укажите корректный российский номер.",
            code: "PROFILE_REQUIRED",
          },
          { status: 409 },
        );
      }
    } else {
      if (
        !("phoneNumber" in body) ||
        typeof body.phoneNumber !== "string" ||
        !("legalDocsAcknowledged" in body) ||
        body.legalDocsAcknowledged !== true ||
        !("consentedToPersonalData" in body) ||
        body.consentedToPersonalData !== true ||
        ("name" in body &&
          (typeof body.name !== "string" || body.name.trim().length > 120))
      ) {
        return NextResponse.json(
          {
            error:
              "Укажите телефон и подтвердите оферту и согласие на обработку данных.",
            code: "LEGAL_ACCEPTANCE_REQUIRED",
          },
          { status: 400 },
        );
      }
      phoneNumber = normalizeRussianPhone(body.phoneNumber) ?? "";
      if (!phoneNumber) {
        return NextResponse.json(
          { error: "Укажите корректный российский номер телефона." },
          { status: 400 },
        );
      }
      contactName =
        "name" in body && typeof body.name === "string" && body.name.trim()
          ? body.name.trim()
          : null;
      legalDocsAcknowledgedAt = new Date();
      personalDataConsentAt = legalDocsAcknowledgedAt;
    }

    let order = await prisma.order.findUnique({
      where: { checkoutKey: body.checkoutKey },
      include: { items: true },
    });
    if (
      order &&
      (order.userId !== userId ||
        (!userId && order.phoneNumber !== phoneNumber))
    ) {
      return NextResponse.json(
        { error: "Не удалось проверить этот заказ. Обновите страницу." },
        { status: 409 },
      );
    }
    if (order && !cartMatchesOrder(items, order.items)) {
      return NextResponse.json(
        { error: "Корзина изменилась. Повторите оформление заказа." },
        { status: 409 },
      );
    }
    if (order?.status === "REJECTED") {
      return NextResponse.json(
        { error: "Этот заказ был отклонён. Создайте новый заказ из корзины." },
        { status: 409 },
      );
    }

    if (!order) {
      const teas = await prisma.tea.findMany({
        where: {
          id: { in: items.map((item) => item.id) },
          isActive: true,
        },
        select: {
          id: true,
          name: true,
          unit: true,
          price: true,
          discountPercent: true,
          moyskladAssortmentId: true,
          looseAssortmentId: true,
          sellByWeight: true,
          wholeWeightGrams: true,
          gramVariants: {
            select: {
              weightGrams: true,
              price: true,
            },
          },
        },
      });
      if (teas.length !== new Set(items.map((item) => item.id)).size) {
        return NextResponse.json(
          { error: "Один из товаров больше недоступен. Обновите корзину." },
          { status: 409 },
        );
      }
      const teaById = new Map(teas.map((tea) => [tea.id, tea]));
      const preparedItems = items.map((item) => {
        const tea = teaById.get(item.id);
        const variant = item.weightGrams === undefined
          ? null
          : tea?.gramVariants.find(
              (option) => option.weightGrams === item.weightGrams,
            );
        const isWholeCake =
          tea?.sellByWeight && item.weightGrams === tea.wholeWeightGrams;
        const assortmentId =
          tea && (isWholeCake || !tea.sellByWeight)
            ? tea.moyskladAssortmentId
            : tea?.looseAssortmentId;
        if (
          !tea ||
          (tea.sellByWeight &&
            (!tea.wholeWeightGrams ||
              item.weightGrams === undefined ||
              (!isWholeCake && !variant))) ||
          (!tea.sellByWeight && item.weightGrams !== undefined) ||
          !assortmentId
        ) {
          throw new StockChangedError(
            "Одна из выбранных фасовок больше недоступна. Обновите каталог.",
          );
        }
        return {
          teaId: tea.id,
          weightGrams: item.weightGrams ?? null,
          moyskladAssortmentId: assortmentId,
          teaName: tea.name,
          teaUnit: tea.sellByWeight ? `${item.weightGrams} г` : tea.unit,
          quantity: item.quantity,
          moyskladQuantity:
            tea.sellByWeight && !isWholeCake
              ? item.quantity * item.weightGrams!
              : item.quantity,
          unitPrice: Math.round(
            (isWholeCake || !tea.sellByWeight
              ? tea.price
              : variant!.price) *
              (isWholeCake || !tea.sellByWeight
                ? 1 - tea.discountPercent / 100
                : 1),
          ),
        };
      });
      const total = preparedItems.reduce(
        (sum, item) => sum + item.unitPrice * item.quantity,
        0,
      );
      if (!Number.isSafeInteger(total) || total > 2_147_483_647) {
        return NextResponse.json(
          { error: "Сумма заказа превышает допустимое значение." },
          { status: 400 },
        );
      }

      const customerLockKey = userId ?? phoneNumber;

      try {
        order = await prisma.$transaction(async (tx) => {
          await tx.$queryRaw`
            WITH lock_guard AS MATERIALIZED (
              SELECT pg_advisory_xact_lock(846210, hashtext(${customerLockKey}))
            )
            SELECT 1 AS locked FROM lock_guard
          `;
          const retry = await tx.order.findUnique({ where: { checkoutKey }, include: { items: true } });
          if (retry) return retry;
          const pendingCount = await tx.order.count({
            where: userId
              ? { userId, status: "PENDING" }
              : { userId: null, phoneNumber, status: "PENDING" },
          });
          if (pendingCount >= MAX_PENDING_ORDERS_PER_USER) {
            throw new PendingOrderLimitError();
          }
          const storeId = process.env.MOYSKLAD_STORE_ID?.trim();
          if (storeId) {
            const recentSnapshots = await tx.moyskladStockSnapshot.findMany({
              where: {
                storeId,
                assortmentId: { in: preparedItems.map((item) => item.moyskladAssortmentId) },
                fetchedAt: { gte: new Date(Date.now() - MAX_PRECHECK_SNAPSHOT_AGE_MS) },
              },
              select: { assortmentId: true, availableStock: true },
            });
            const stockByAssortmentId = new Map(
              recentSnapshots.map((snapshot) => [snapshot.assortmentId, snapshot.availableStock]),
            );
            const requiredByAssortment = new Map<string, number>();
            for (const item of preparedItems) {
              requiredByAssortment.set(
                item.moyskladAssortmentId,
                (requiredByAssortment.get(item.moyskladAssortmentId) ?? 0) +
                  item.moyskladQuantity,
              );
            }
            for (const [assortmentId, required] of requiredByAssortment) {
              const available = stockByAssortmentId.get(assortmentId);
              if (available !== undefined && required > available + 1e-8) {
                throw new StockChangedError(
                  "По последним данным склада этого количества нет. Обновите каталог и проверьте корзину.",
                );
              }
            }
          }
          return tx.order.create({
            data: {
              checkoutKey,
              moyskladSyncRequired: true,
              userId,
              contactName,
              phoneNumber,
              legalDocsAcknowledgedAt,
              legalDocsVersion: LEGAL_DOCUMENTS_VERSION,
              personalDataConsentAt,
              personalDataConsentVersion: PERSONAL_DATA_CONSENT_VERSION,
              total,
              items: { create: preparedItems },
            },
            include: { items: true },
          });
        }) as NonNullable<typeof order>;
      } catch (error) {
        if (error instanceof PendingOrderLimitError) {
          return NextResponse.json(
            {
              error:
                "У вас уже есть 3 неподтверждённых заказа. Дождитесь подтверждения или попросите магазин отменить один из них.",
              code: "PENDING_ORDER_LIMIT",
            },
            { status: 429 },
          );
        }
        if (error instanceof StockChangedError) {
          return NextResponse.json(
            { error: error.message, code: "STOCK_CHANGED" },
            { status: 409 },
          );
        }
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        ) {
          order = await prisma.order.findUnique({
            where: { checkoutKey: body.checkoutKey },
            include: { items: true },
          });
        } else {
          throw error;
        }
      }
      if (
        !order ||
        order.userId !== userId ||
        (!userId && order.phoneNumber !== phoneNumber)
      ) {
        throw new Error("Не удалось сохранить заказ.");
      }
    }

    order = await prisma.$transaction(async (tx) => {
          const [lock] = await tx.$queryRaw<{ locked: boolean }[]>`
            SELECT pg_try_advisory_xact_lock(846211, 1) AS locked
          `;
          if (!lock?.locked) throw new CheckoutBusyError();
      const currentOrder = await tx.order.findUniqueOrThrow({ where: { id: order!.id }, include: { items: true } });
      if (currentOrder.moyskladOrderId) return currentOrder;
      const externalCode = `mf-web-${checkoutKey}`;
      let moyskladOrder = await findMoyskladCustomerOrder(externalCode);
      if (!moyskladOrder) {
        const orderItems = currentOrder.items.flatMap((item) => {
          const assortmentId = item.moyskladAssortmentId;
          if (!assortmentId) {
            throw new MoyskladError(
              "У заказа нет сохранённой связи с товаром МойСклад.",
            );
          }
          const moyskladQuantity = item.moyskladQuantity ?? item.quantity;
          const gramPriceRows =
            item.weightGrams !== null && moyskladQuantity !== item.quantity
              ? getMoyskladGramPriceRows(
                  item.weightGrams,
                  item.unitPrice * 100,
                  item.quantity,
                )
              : [
                  {
                    quantity: moyskladQuantity,
                    priceKopecks: item.unitPrice * 100,
                  },
                ];
          if (
            gramPriceRows.reduce((sum, row) => sum + row.quantity, 0) !==
            moyskladQuantity
          ) {
            throw new MoyskladError(
              "Количество граммов в заказе не совпадает с фасовкой.",
            );
          }
          return gramPriceRows.map((row) => ({
            assortmentId,
            quantity: row.quantity,
            priceKopecks: row.priceKopecks,
          }));
        });
        const stock = await getMoyskladAvailableStock(
          orderItems.map((item) => item.assortmentId),
          { deduplicate: false, cache: false },
        );
        validateAvailableStock(orderItems, stock);
        moyskladOrder = await createMoyskladCustomerOrder({ externalCode, localOrderId: currentOrder.id, contactName: currentOrder.contactName, phoneNumber: currentOrder.phoneNumber, items: orderItems });
      }
      return tx.order.update({ where: { id: currentOrder.id }, data: { moyskladOrderId: moyskladOrder.id }, include: { items: true } });
    }, { maxWait: 10_000, timeout: 90_000 });

    return NextResponse.json(orderResponse(order));
  } catch (error) {
    if (error instanceof CheckoutBusyError) {
      return NextResponse.json(
        { error: "Уже оформляется другой заказ. Подождите пару секунд и повторите попытку.", code: "CHECKOUT_BUSY" },
        { status: 503, headers: { "Retry-After": "2" } },
      );
    }
    if (error instanceof StockChangedError) {
      // A stock conflict means checkout never completed. Remove the temporary
      // local order instead of leaving a rejected/unsynced entry in order history.
      // The checkout key becomes reusable, so the customer can retry after
      // updating the cart. Never delete an order already linked to MoySklad.
      await prisma.order.deleteMany({
        where: {
          checkoutKey: (body as { checkoutKey?: string }).checkoutKey,
          userId,
          ...(!userId ? { phoneNumber } : {}),
          status: "PENDING",
          moyskladOrderId: null,
        },
      }).catch((cleanupError: unknown) => {
        console.error("Не удалось удалить незавершённый заказ после изменения остатков.", cleanupError);
      });
      const storeId = process.env.MOYSKLAD_STORE_ID?.trim();
      if (storeId && error.latestStock) {
        const fetchedAt = new Date();
        await prisma.$transaction(
          [...error.latestStock].map(([assortmentId, availableStock]) =>
            prisma.moyskladStockSnapshot.upsert({
              where: { storeId_assortmentId: { storeId, assortmentId } },
              create: { storeId, assortmentId, availableStock, fetchedAt },
              update: { availableStock, fetchedAt },
            }),
          ),
        ).catch((snapshotError: unknown) => {
          console.error("Не удалось обновить снимок остатков после отказа оформления.", snapshotError);
        });
      }
    }
    if (!(error instanceof MoyskladError && error.suppressed)) {
      console.error("Не удалось записать заказ в МойСклад.", error);
    }
    const isMoyskladFailure = error instanceof MoyskladError;
    return NextResponse.json(
      {
        error: isMoyskladFailure
          ? error.message
          : "Не удалось оформить заказ. Проверьте соединение и попробуйте ещё раз.",
        code: error instanceof StockChangedError
          ? "STOCK_CHANGED"
          : isMoyskladFailure ? "MOYSKLAD_SYNC_FAILED" : "ORDER_FAILED",
      },
      {
        status: isMoyskladFailure && (error.status === 409 || error.status === 503)
          ? error.status
          : 502,
      },
    );
  }
}
