import type { Prisma } from "@prisma/client";

export async function lockMoyskladOrderMutation(
  tx: Prisma.TransactionClient,
  orderId: string,
) {
  await tx.$queryRaw`
    WITH lock_guard AS MATERIALIZED (
      SELECT pg_advisory_xact_lock(846213, hashtext(${orderId}))
    )
    SELECT 1 AS locked FROM lock_guard
  `;
}
