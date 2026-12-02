CREATE TABLE "TeaGramVariant" (
    "id" SERIAL NOT NULL,
    "teaId" INTEGER NOT NULL,
    "weightGrams" INTEGER NOT NULL,
    "price" INTEGER NOT NULL,
    "moyskladAssortmentId" TEXT NOT NULL,

    CONSTRAINT "TeaGramVariant_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TeaGramVariant_moyskladAssortmentId_key"
ON "TeaGramVariant"("moyskladAssortmentId");

CREATE UNIQUE INDEX "TeaGramVariant_teaId_weightGrams_key"
ON "TeaGramVariant"("teaId", "weightGrams");

ALTER TABLE "OrderItem"
ADD COLUMN "weightGrams" INTEGER;

ALTER TABLE "Tea"
ADD COLUMN "sellByWeight" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "TeaGramVariant"
ADD CONSTRAINT "TeaGramVariant_teaId_fkey"
FOREIGN KEY ("teaId") REFERENCES "Tea"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
