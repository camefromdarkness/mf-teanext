export type MoyskladRateUsage = {
  usedUnits: number;
  activeRequests: number;
  oldestRequest: Date | null;
  earliestLease: Date | null;
  entityPuts: number;
  oldestEntityPut: Date | null;
};

export function canAcquireMoyskladRateSlot(
  usage: MoyskladRateUsage,
  units: number,
  putEntity: string | null,
): boolean;

export function computeMoyskladRateWaitMs(
  usage: MoyskladRateUsage,
  units: number,
  putEntity: string | null,
  now: number,
): number;
