const MAX_PARALLEL_API_REQUESTS = 4;
const API_BUDGET_WINDOW_MS = 3_000;
const API_BUDGET_UNITS = 30;
const MAX_ENTITY_PUTS_PER_MINUTE = 50;
const ENTITY_PUT_WINDOW_MS = 60_000;

export function canAcquireMoyskladRateSlot(usage, units, putEntity) {
  return (
    usage.activeRequests < MAX_PARALLEL_API_REQUESTS &&
    usage.usedUnits + units <= API_BUDGET_UNITS &&
    (putEntity === null || usage.entityPuts < MAX_ENTITY_PUTS_PER_MINUTE)
  );
}

export function computeMoyskladRateWaitMs(usage, units, putEntity, now) {
  const releaseTimes = [];
  if (usage.activeRequests >= MAX_PARALLEL_API_REQUESTS && usage.earliestLease) {
    releaseTimes.push(usage.earliestLease.getTime());
  }
  if (usage.usedUnits + units > API_BUDGET_UNITS && usage.oldestRequest) {
    releaseTimes.push(usage.oldestRequest.getTime() + API_BUDGET_WINDOW_MS + 1);
  }
  if (
    putEntity !== null &&
    usage.entityPuts >= MAX_ENTITY_PUTS_PER_MINUTE &&
    usage.oldestEntityPut
  ) {
    releaseTimes.push(usage.oldestEntityPut.getTime() + ENTITY_PUT_WINDOW_MS + 1);
  }
  const waitUntil = releaseTimes.length ? Math.max(...releaseTimes) : now + 100;
  return Math.max(25, waitUntil - now);
}
