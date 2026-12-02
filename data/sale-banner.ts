export type SaleBannerSettings = {
  title: string;
  marqueeSale: string;
  marqueeEvent: string;
  subtitle: string;
  background: string;
  textColor: string;
  accentColor: string;
  isVisible: boolean;
};

export const DEFAULT_SALE_BANNER: SaleBannerSettings = {
  title: "Распродажа 11.11 — Чёрная пятница 11.11",
  marqueeSale: "РАСПРОДАЖА 11.11",
  marqueeEvent: "ЧЁРНАЯ ПЯТНИЦА 11.11",
  subtitle: "Скидки на выбранные чаи",
  background: "#100c17",
  textColor: "#ffffff",
  accentColor: "#d6bd7f",
  isVisible: true,
};
