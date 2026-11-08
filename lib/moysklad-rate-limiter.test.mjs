import assert from "node:assert/strict";
import test from "node:test";
import {
  canAcquireMoyskladRateSlot,
  computeMoyskladRateWaitMs,
} from "./moysklad-rate-limit-core.mjs";

test("allows a request only when concurrency, budget, and PUT caps all have room", () => {
  const usage = {
    usedUnits: 24,
    activeRequests: 3,
    oldestRequest: null,
    earliestLease: null,
    entityPuts: 49,
    oldestEntityPut: null,
  };
  assert.equal(canAcquireMoyskladRateSlot(usage, 5, "/entity/customerorder/abc"), true);
  assert.equal(canAcquireMoyskladRateSlot({ ...usage, activeRequests: 4 }, 4, null), false);
  assert.equal(canAcquireMoyskladRateSlot({ ...usage, usedUnits: 29 }, 4, null), false);
  assert.equal(canAcquireMoyskladRateSlot({ ...usage, entityPuts: 50 }, 4, "/entity/customerorder/abc"), false);
});

test("waits until the oldest request leaves the 3-second budget window", () => {
  const now = 10_000;
  assert.equal(
    computeMoyskladRateWaitMs(
      { usedUnits: 29, activeRequests: 1, oldestRequest: new Date(8_000), earliestLease: null, entityPuts: 0, oldestEntityPut: null },
      4,
      null,
      now,
    ),
    1_001,
  );
});

test("waits for an active request lease when all parallel slots are occupied", () => {
  const now = 10_000;
  assert.equal(
    computeMoyskladRateWaitMs(
      { usedUnits: 4, activeRequests: 4, oldestRequest: null, earliestLease: new Date(10_800), entityPuts: 0, oldestEntityPut: null },
      4,
      null,
      now,
    ),
    800,
  );
});

test("waits until the per-entity PUT limit clears", () => {
  const now = 10_000;
  assert.equal(
    computeMoyskladRateWaitMs(
      { usedUnits: 0, activeRequests: 0, oldestRequest: null, earliestLease: null, entityPuts: 50, oldestEntityPut: new Date(9_500) },
      4,
      "/entity/customerorder/abc",
      now,
    ),
    59_501,
  );
});

test("waits until all active limits clear", () => {
  const now = 10_000;
  assert.equal(
    computeMoyskladRateWaitMs(
      { usedUnits: 29, activeRequests: 4, oldestRequest: new Date(9_500), earliestLease: new Date(10_200), entityPuts: 50, oldestEntityPut: new Date(9_900) },
      4,
      "/entity/customerorder/abc",
      now,
    ),
    59_901,
  );
});

