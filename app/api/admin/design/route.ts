import { NextResponse } from "next/server";
import { authorizeStaff } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { getSiteLogoUrl } from "@/lib/site-design";

const DEFAULT_SITE_LOGO_URL = "/logo.png";
const UPLOADED_SITE_LOGO_PATTERN = /^\/api\/uploads\/teas\/[0-9a-f-]{36}\.webp$/i;

export async function GET() {
  const access = await authorizeStaff();
  if (!access.authorized) return access.response;

  try {
    return NextResponse.json(
      { logoUrl: await getSiteLogoUrl() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Не удалось загрузить настройки дизайна сайта.", error);
    return NextResponse.json(
      { error: "Не удалось загрузить настройки дизайна." },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request) {
  const access = await authorizeStaff(["ADMIN", "SUPER_ADMIN"]);
  if (!access.authorized) return access.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Некорректный запрос." }, { status: 400 });
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("logoUrl" in body) ||
    typeof body.logoUrl !== "string" ||
    (body.logoUrl !== DEFAULT_SITE_LOGO_URL && !UPLOADED_SITE_LOGO_PATTERN.test(body.logoUrl))
  ) {
    return NextResponse.json({ error: "Выберите корректный файл логотипа." }, { status: 400 });
  }

  try {
    const setting = await prisma.siteSetting.upsert({
      where: { key: "siteLogoUrl" },
      create: { key: "siteLogoUrl", value: body.logoUrl },
      update: { value: body.logoUrl },
      select: { value: true },
    });
    return NextResponse.json({ logoUrl: setting.value });
  } catch (error) {
    console.error("Не удалось сохранить логотип сайта.", error);
    return NextResponse.json(
      { error: "Не удалось сохранить логотип сайта." },
      { status: 500 },
    );
  }
}
