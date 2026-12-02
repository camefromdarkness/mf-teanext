import "server-only";
import { DEFAULT_SALE_BANNER, type SaleBannerSettings } from "@/data/sale-banner";
import { prisma } from "@/lib/prisma";

export { DEFAULT_SALE_BANNER };
export type { SaleBannerSettings };

export async function getSaleBannerSettings(): Promise<SaleBannerSettings> {
  const settings = await prisma.saleBannerSettings.findUnique({
    where: { id: "main" },
  });
  if (!settings) return DEFAULT_SALE_BANNER;

  return {
    title: settings.title,
    marqueeSale: settings.marqueeSale,
    marqueeEvent: settings.marqueeEvent,
    subtitle: settings.subtitle,
    background: settings.background,
    textColor: settings.textColor,
    accentColor: settings.accentColor,
    isVisible: settings.isVisible,
  };
}
