CREATE TYPE "ReviewStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

CREATE TABLE "Review" (
  "id" TEXT NOT NULL,
  "orderItemId" TEXT NOT NULL,
  "teaId" INTEGER NOT NULL,
  "userId" TEXT NOT NULL,
  "rating" INTEGER NOT NULL,
  "text" VARCHAR(2000) NOT NULL,
  "authorName" VARCHAR(80) NOT NULL,
  "status" "ReviewStatus" NOT NULL DEFAULT 'PENDING',
  "publicationConsentAt" TIMESTAMP(3) NOT NULL,
  "publishedAt" TIMESTAMP(3),
  "moderatedAt" TIMESTAMP(3),
  "moderatedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Review_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Review_rating_check" CHECK ("rating" >= 1 AND "rating" <= 5)
);

CREATE UNIQUE INDEX "Review_orderItemId_key" ON "Review"("orderItemId");
CREATE INDEX "Review_status_publishedAt_idx" ON "Review"("status", "publishedAt");
CREATE INDEX "Review_teaId_status_publishedAt_idx" ON "Review"("teaId", "status", "publishedAt");
CREATE INDEX "Review_userId_createdAt_idx" ON "Review"("userId", "createdAt");

ALTER TABLE "Review" ADD CONSTRAINT "Review_orderItemId_fkey"
  FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Review" ADD CONSTRAINT "Review_teaId_fkey"
  FOREIGN KEY ("teaId") REFERENCES "Tea"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Review" ADD CONSTRAINT "Review_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
