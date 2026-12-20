import { createHmac, timingSafeEqual } from "node:crypto";

const TOKEN_TTL_SECONDS = 24 * 60 * 60;

function authSecret() {
  return process.env.AUTH_SECRET?.trim() || null;
}

export function createPaymentStatusToken(orderId: string) {
  const secret = authSecret();
  if (!secret) throw new Error("Не настроен секрет проверки статуса оплаты.");

  const expiresAt = Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS;
  const payload = `${orderId}:${expiresAt}`;
  const signature = createHmac("sha256", secret).update(payload).digest("hex");
  return `${expiresAt}.${signature}`;
}

export function verifyPaymentStatusToken(orderId: string, token: string | null) {
  const secret = authSecret();
  if (!secret || !token) return false;

  const match = /^(\d{10})\.([a-f0-9]{64})$/.exec(token);
  if (!match) return false;
  const expiresAt = Number(match[1]);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= now || expiresAt > now + TOKEN_TTL_SECONDS + 60) {
    return false;
  }

  const expected = Buffer.from(
    createHmac("sha256", secret).update(`${orderId}:${expiresAt}`).digest("hex"),
    "hex",
  );
  const received = Buffer.from(match[2], "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}
