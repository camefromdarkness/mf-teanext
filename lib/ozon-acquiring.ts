import { createHash, timingSafeEqual } from "node:crypto";

const API_URL = "https://payapi.ozon.ru";
const PAYMENT_ALGORITHM = "PAY_ALGO_SMS";

type OzonOrderResponse = {
  order?: { id?: unknown; payLink?: unknown };
  status?: unknown;
  code?: unknown;
  details?: unknown;
  message?: unknown;
  requestId?: unknown;
};

type OzonNotification = {
  accessKey?: unknown;
  orderID?: unknown;
  extOrderID?: unknown;
  transactionID?: unknown;
  transactionUID?: unknown;
  extTransactionID?: unknown;
  amount?: unknown;
  currencyCode?: unknown;
  status?: unknown;
  operationType?: unknown;
  requestSign?: unknown;
};

type VerifiedOzonNotification = OzonNotification & {
  orderID: string;
  extOrderID: string;
  amount: number;
  currencyCode: string;
  status: string;
  operationType: "Payment";
};

function config() {
  const accessKey = process.env.OZON_ACQUIRING_ACCESS_KEY?.trim();
  const secretKey = process.env.OZON_ACQUIRING_SECRET_KEY?.trim();
  const notificationSecretKey = process.env.OZON_ACQUIRING_NOTIFICATION_SECRET?.trim();
  if (!accessKey || !secretKey || !notificationSecretKey) return null;
  return { accessKey, secretKey, notificationSecretKey };
}

function sha256(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function summarizeOzonErrorDetails(details: unknown) {
  if (!Array.isArray(details)) return null;

  const summaries: string[] = [];
  for (const detail of details) {
    if (typeof detail !== "object" || detail === null || Array.isArray(detail)) {
      if (typeof detail === "string") summaries.push(detail);
      continue;
    }

    const record = detail as Record<string, unknown>;
    if (Array.isArray(record.fieldViolations)) {
      for (const violation of record.fieldViolations) {
        if (typeof violation !== "object" || violation === null || Array.isArray(violation)) continue;
        const fields = violation as Record<string, unknown>;
        const field = typeof fields.field === "string" ? fields.field : "";
        const description = typeof fields.description === "string" ? fields.description : "";
        const summary = [field, description].filter(Boolean).join(": ");
        if (summary) summaries.push(summary);
      }
    }

    for (const key of ["reason", "message", "description"]) {
      if (typeof record[key] === "string") summaries.push(record[key]);
    }
  }

  return summaries.length ? summaries.join("; ").slice(0, 240) : null;
}

export function ozonAcquiringIsConfigured() {
  return config() !== null;
}

export async function createOzonCheckoutOrder(input: {
  orderId: string;
  totalRubles: number;
  phoneNumber: string;
  items: { name: string; quantity: number; unitPriceRubles: number }[];
  successUrl: string;
  failUrl: string;
  notificationUrl: string;
}) {
  const credentials = config();
  if (!credentials) throw new Error("Ozon Acquiring не настроен.");
  const extId = `mf-web-${input.orderId}`;
  const amountValue = String(input.totalRubles * 100);
  const fingerprint = [
    credentials.accessKey,
    "", // expiresAt
    extId,
    "", // fiscalizationType: use the store setting
    PAYMENT_ALGORITHM,
    "643",
    amountValue,
    credentials.secretKey,
  ].join("");
  const response = await fetch(`${API_URL}/v1/createOrder`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({
      accessKey: credentials.accessKey,
      amount: { currencyCode: "643", value: amountValue },
      extId,
      mode: "MODE_SHORTENED",
      items: input.items.map((item) => ({
        name: item.name,
        quantity: item.quantity,
        price: { currencyCode: "643", value: String(item.unitPriceRubles * 100) },
        vat: "VAT_5",
      })),
      paymentAlgorithm: PAYMENT_ALGORITHM,
      fiscalizationPhone: input.phoneNumber,
      successUrl: input.successUrl,
      failUrl: input.failUrl,
      notificationUrl: input.notificationUrl,
      requestSign: sha256(fingerprint),
    }),
  });
  const result = await response.json().catch(() => null) as OzonOrderResponse | null;
  if (!response.ok) {
    const errorCode =
      typeof result?.code === "string" || typeof result?.code === "number"
        ? `, code ${result.code}`
        : "";
    const errorMessage =
      typeof result?.message === "string"
        ? `: ${result.message.slice(0, 240)}`
        : "";
    const errorDetails = summarizeOzonErrorDetails(result?.details);
    const rawDetails = errorDetails
      ? null
      : result
        ? JSON.stringify(result).slice(0, 600)
        : null;
    const errorDetailsMessage = errorDetails ? `; details: ${errorDetails}` : "";
    const rawDetailsMessage = rawDetails ? `; rawResponse: ${rawDetails}` : "";
    const requestId =
      typeof result?.requestId === "string"
        ? result.requestId
        : response.headers.get("x-request-id");
    const requestIdMessage = requestId ? `; requestId: ${requestId}` : "";
    throw new Error(
      `Ozon Acquiring не создал платёж (HTTP ${response.status}${errorCode})${errorMessage}${errorDetailsMessage}${rawDetailsMessage}${requestIdMessage}.`,
    );
  }
  if (typeof result?.order?.id !== "string" || typeof result.order.payLink !== "string") {
    throw new Error(`Ozon Acquiring не создал платёж (HTTP ${response.status}).`);
  }
  if (!result.order.payLink.startsWith("https://")) {
    throw new Error("Ozon Acquiring вернул некорректную ссылку на оплату.");
  }
  return { id: result.order.id, payLink: result.order.payLink };
}

export async function getOzonCheckoutOrderStatus(orderId: string, externalOrderId: string) {
  const credentials = config();
  if (!credentials) throw new Error("Ozon Acquiring не настроен.");
  const fingerprint = [orderId, externalOrderId, credentials.accessKey, credentials.secretKey].join("");
  const response = await fetch(`${API_URL}/v1/getOrderStatus`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({
      accessKey: credentials.accessKey,
      id: orderId,
      extId: externalOrderId,
      requestSign: sha256(fingerprint),
    }),
  });
  const result = await response.json().catch(() => null) as OzonOrderResponse | null;
  if (!response.ok || typeof result?.status !== "string") {
    throw new Error(`Ozon Acquiring не вернул статус заказа (HTTP ${response.status}).`);
  }
  return result.status;
}

export async function cancelOzonCheckoutOrder(orderId: string) {
  const credentials = config();
  if (!credentials) throw new Error("Ozon Acquiring не настроен.");
  const fingerprint = [orderId, credentials.accessKey, credentials.secretKey].join("");
  const response = await fetch(`${API_URL}/v1/cancelOrder`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({
      accessKey: credentials.accessKey,
      id: orderId,
      requestSign: sha256(fingerprint),
    }),
  });
  if (!response.ok) {
    throw new Error(`Ozon Acquiring не отменил неоплаченный заказ (HTTP ${response.status}).`);
  }
}

export function verifyOzonNotification(value: unknown): VerifiedOzonNotification | null {
  const credentials = config();
  if (!credentials || typeof value !== "object" || value === null) return null;
  const notification = value as OzonNotification;
  if (
    notification.accessKey !== credentials.accessKey ||
    typeof notification.requestSign !== "string" ||
    typeof notification.orderID !== "string" ||
    typeof notification.extOrderID !== "string" ||
    !Number.isSafeInteger(notification.amount) ||
    typeof notification.currencyCode !== "string" ||
    typeof notification.status !== "string" ||
    notification.operationType !== "Payment"
  ) return null;

  const transactionId = notification.transactionID ?? notification.transactionUID ?? "";
  const externalId = notification.orderID
    ? notification.extOrderID
    : String(notification.extTransactionID ?? "");
  const fingerprint = [
    credentials.accessKey,
    notification.orderID,
    transactionId,
    externalId,
    notification.amount,
    notification.currencyCode,
    credentials.notificationSecretKey,
  ].join("|");
  const expected = Buffer.from(sha256(fingerprint), "hex");
  const received = Buffer.from(notification.requestSign, "hex");
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null;
  return notification as VerifiedOzonNotification;
}
