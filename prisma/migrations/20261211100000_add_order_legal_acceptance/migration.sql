ALTER TABLE "Order"
  ADD COLUMN "legalDocsAcknowledgedAt" TIMESTAMP(3),
  ADD COLUMN "legalDocsVersion" TEXT,
  ADD COLUMN "personalDataConsentAt" TIMESTAMP(3),
  ADD COLUMN "personalDataConsentVersion" TEXT;
