CREATE TABLE "MoyskladApiRequest" (
    "id" UUID NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "units" INTEGER NOT NULL,
    "putEntity" TEXT,

    CONSTRAINT "MoyskladApiRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MoyskladApiRequest_requestedAt_idx"
ON "MoyskladApiRequest"("requestedAt");

CREATE INDEX "MoyskladApiRequest_expiresAt_idx"
ON "MoyskladApiRequest"("expiresAt");

CREATE INDEX "MoyskladApiRequest_putEntity_requestedAt_idx"
ON "MoyskladApiRequest"("putEntity", "requestedAt");

CREATE TABLE "MoyskladApiFailure" (
    "id" VARCHAR(64) NOT NULL,
    "status" INTEGER,
    "code" INTEGER,
    "message" VARCHAR(255) NOT NULL,
    "blockedUntil" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MoyskladApiFailure_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MoyskladApiFailure_blockedUntil_idx"
ON "MoyskladApiFailure"("blockedUntil");
