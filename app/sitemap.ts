import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { getSiteUrl, isPublicSiteConfigured } from "@/lib/site-url";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  if (!isPublicSiteConfigured()) return [];

  const siteUrl = getSiteUrl();
  return [
    { url: siteUrl.toString() },
    { url: new URL("/payment-delivery", siteUrl).toString() },
    { url: new URL("/returns", siteUrl).toString() },
    { url: new URL("/terms", siteUrl).toString() },
    { url: new URL("/privacy", siteUrl).toString() },
    { url: new URL("/personal-data-consent", siteUrl).toString() },
    { url: new URL("/requisites", siteUrl).toString() },
  ];
}
