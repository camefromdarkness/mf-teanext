ALTER TABLE "Order"
ADD COLUMN "moyskladStatusCheckedAt" TIMESTAMP(3);

CREATE TABLE "MoyskladStockSnapshot" (
    "storeId" TEXT NOT NULL,
    "assortmentId" TEXT NOT NULL,
    "availableStock" DOUBLE PRECISION NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MoyskladStockSnapshot_pkey" PRIMARY KEY ("storeId", "assortmentId")
);

CREATE INDEX "MoyskladStockSnapshot_storeId_fetchedAt_idx"
ON "MoyskladStockSnapshot"("storeId", "fetchedAt");

CREATE TABLE "MoyskladSyncTask" (
    "id" TEXT NOT NULL,
    "nextRunAt" TIMESTAMP(3) NOT NULL,
    "leaseUntil" TIMESTAMP(3),
    "lastAttemptAt" TIMESTAMP(3),
    "lastSuccessAt" TIMESTAMP(3),
    "lastError" VARCHAR(255),
    "payload" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MoyskladSyncTask_pkey" PRIMARY KEY ("id")
);
