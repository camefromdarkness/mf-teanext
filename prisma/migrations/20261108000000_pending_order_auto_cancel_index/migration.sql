CREATE INDEX "Order_status_createdAt_moyskladStatusCheckedAt_idx"
ON "Order"("status", "createdAt", "moyskladStatusCheckedAt");

ALTER TABLE "Order"
ADD COLUMN "moyskladAutoCancelAttemptedAt" TIMESTAMP(3);

CREATE INDEX "Order_status_createdAt_moyskladAutoCancelAttemptedAt_idx"
ON "Order"("status", "createdAt", "moyskladAutoCancelAttemptedAt");
