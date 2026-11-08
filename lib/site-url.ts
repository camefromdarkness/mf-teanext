const DEFAULT_SITE_URL = "http://localhost:3000";

export function getSiteUrl() {
  return new URL(process.env.SITE_URL || process.env.AUTH_URL || DEFAULT_SITE_URL);
}

export function isPublicSiteConfigured() {
  return Boolean(process.env.SITE_URL);
}
