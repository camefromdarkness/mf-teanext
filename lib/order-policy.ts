const DEFAULT_MOYSKLAD_ORDER_AUTO_CANCEL_HOURS = 6;
const MAX_MOYSKLAD_ORDER_AUTO_CANCEL_HOURS = 24 * 30;

export function getMoyskladOrderAutoCancelHours() {
  const rawValue = process.env.MOYSKLAD_ORDER_AUTO_CANCEL_HOURS?.trim();
  if (!rawValue) return DEFAULT_MOYSKLAD_ORDER_AUTO_CANCEL_HOURS;

  const hours = Number(rawValue);
  if (
    !Number.isSafeInteger(hours) ||
    hours < 1 ||
    hours > MAX_MOYSKLAD_ORDER_AUTO_CANCEL_HOURS
  ) {
    console.error(
      `MOYSKLAD_ORDER_AUTO_CANCEL_HOURS должен быть целым числом от 1 до ${MAX_MOYSKLAD_ORDER_AUTO_CANCEL_HOURS}. Используется значение по умолчанию: ${DEFAULT_MOYSKLAD_ORDER_AUTO_CANCEL_HOURS}.`,
    );
    return DEFAULT_MOYSKLAD_ORDER_AUTO_CANCEL_HOURS;
  }
  return hours;
}

export function getMoyskladOrderAutoCancelMs() {
  return getMoyskladOrderAutoCancelHours() * 60 * 60_000;
}
