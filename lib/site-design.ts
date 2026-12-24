import "server-only";
import { prisma } from "@/lib/prisma";

const DEFAULT_SITE_LOGO_URL = "/logo.png";
const UPLOADED_SITE_LOGO_PATTERN = /^\/api\/uploads\/teas\/[0-9a-f-]{36}\.webp$/i;

export async function getSiteLogoUrl() {
  const setting = await prisma.siteSetting.findUnique({
    where: { key: "siteLogoUrl" },
    select: { value: true },
  });
  return setting && UPLOADED_SITE_LOGO_PATTERN.test(setting.value)
    ? setting.value
    : DEFAULT_SITE_LOGO_URL;
}
