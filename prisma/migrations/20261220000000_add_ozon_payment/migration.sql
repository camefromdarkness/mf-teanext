ALTER TABLE "Order" ADD COLUMN "ozonOrderId" TEXT;

CREATE UNIQUE INDEX "Order_ozonOrderId_key" ON "Order"("ozonOrderId");
