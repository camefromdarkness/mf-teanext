ALTER TABLE "Tea"
ADD COLUMN "wholeWeightGrams" INTEGER;

ALTER TABLE "OrderItem"
ADD COLUMN "moyskladQuantity" DOUBLE PRECISION;

DROP INDEX "TeaGramVariant_moyskladAssortmentId_key";

ALTER TABLE "TeaGramVariant"
DROP COLUMN "moyskladAssortmentId";
