import { NextResponse } from "next/server";
import { authorizeStaff } from "@/lib/admin-auth";
import { DEFAULT_SALE_BANNER } from "@/data/sale-banner";
import { prisma } from "@/lib/prisma";

const textLimits = {
  title: 200,
  marqueeSale: 100,
  marqueeEvent: 100,
  subtitle: 200,
} as const;
const colorPattern = /^#[0-9a-fA-F]{6}$/;

function parseSettings(value: unknown) {
  if (typeof value !== "object" || value === null) return null;
  const input = value as Record<string, unknown>;

  for (const [key, max] of Object.entries(textLimits)) {
    const text = input[key];
    if (
      typeof text !== "string" ||
      text.trim().length === 0 ||
      text.length > max
    ) {
      return null;
    }
  }
  for (const key of ["background", "textColor", "accentColor"] as const) {
    if (typeof input[key] !== "string" || !colorPattern.test(input[key])) {
      return null;
    }
  }
  if (typeof input.isVisible !== "boolean") return null;

  return {
    title: (input.title as string).trim(),
    marqueeSale: (input.marqueeSale as string).trim(),
    marqueeEvent: (input.marqueeEvent as string).trim(),
    subtitle: (input.subtitle as string).trim(),
    background: input.background as string,
    textColor: input.textColor as string,
    accentColor: input.accentColor as string,
    isVisible: input.isVisible,
  };
}

export async function GET() {
  try {
    const settings = await prisma.saleBannerSettings.findUnique({
      where: { id: "main" },
    });
    return NextResponse.json(
      settings ?? { id: "main", ...DEFAULT_SALE_BANNER },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Не удалось загрузить настройки баннера.", error);
    return NextResponse.json(
      { error: "Не удалось загрузить настройки баннера." },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request) {
  const access = await authorizeStaff();
  if (!access.authorized) return access.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Некорректный запрос." },
      { status: 400 },
    );
  }
  const settings = parseSettings(body);
  if (!settings) {
    return NextResponse.json(
      { error: "Проверьте тексты и цвета баннера." },
      { status: 400 },
    );
  }

  try {
    const saved = await prisma.saleBannerSettings.upsert({
      where: { id: "main" },
      create: { id: "main", ...settings },
      update: settings,
    });
    return NextResponse.json(saved, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Не удалось сохранить настройки баннера.", error);
    return NextResponse.json(
      { error: "Не удалось сохранить настройки баннера." },
      { status: 500 },
    );
  }
}
