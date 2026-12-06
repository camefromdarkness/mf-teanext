-- AlterTable
ALTER TABLE "Tea" ADD COLUMN "looseAssortmentId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Tea_looseAssortmentId_key" ON "Tea"("looseAssortmentId");