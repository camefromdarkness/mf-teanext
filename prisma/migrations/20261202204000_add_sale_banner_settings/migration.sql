CREATE TABLE "SaleBannerSettings" (
  "id" TEXT NOT NULL DEFAULT 'main',
  "title" VARCHAR(200) NOT NULL DEFAULT 'Распродажа 11.11 — Чёрная пятница 11.11',
  "marqueeSale" VARCHAR(100) NOT NULL DEFAULT 'РАСПРОДАЖА 11.11',
  "marqueeEvent" VARCHAR(100) NOT NULL DEFAULT 'ЧЁРНАЯ ПЯТНИЦА 11.11',
  "subtitle" VARCHAR(200) NOT NULL DEFAULT 'Скидки на выбранные чаи',
  "background" VARCHAR(7) NOT NULL DEFAULT '#000000',
  "textColor" VARCHAR(7) NOT NULL DEFAULT '#ffffff',
  "accentColor" VARCHAR(7) NOT NULL DEFAULT '#d6bd7f',
  "isVisible" BOOLEAN NOT NULL DEFAULT true,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "SaleBannerSettings_pkey" PRIMARY KEY ("id")
);
