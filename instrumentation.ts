export async function register() {
  if (
    process.env.NEXT_RUNTIME !== "nodejs" ||
    process.env.NEXT_PHASE === "phase-production-build" ||
    process.env.MOYSKLAD_SYNC_ENABLED !== "true"
  ) {
    return;
  }

  const { startMoyskladSyncScheduler } = await import("./lib/moysklad-sync");
  startMoyskladSyncScheduler();
}
