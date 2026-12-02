CREATE TABLE "TeaGramVariant" (
    "id" SERIAL NOT NULL,
    "teaId" INTEGER NOT NULL,
    "weightGrams" INTEGER NOT NULL,
    "price" INTEGER NOT NULL,

    CONSTRAINT "TeaGramVariant_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TeaGramVariant_teaId_weightGrams_key"
ON "TeaGramVariant"("teaId", "weightGrams");

ALTER TABLE "OrderItem"
ADD COLUMN "weightGrams" INTEGER,
ADD COLUMN "moyskladQuantity" DOUBLE PRECISION;

ALTER TABLE "Tea"
ADD COLUMN "sellByWeight" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "wholeWeightGrams" INTEGER;

ALTER TABLE "TeaGramVariant"
ADD CONSTRAINT "TeaGramVariant_teaId_fkey"
FOREIGN KEY ("teaId") REFERENCES "Tea"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
