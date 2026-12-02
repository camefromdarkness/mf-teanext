import { NextResponse } from "next/server";
import { getTeas } from "@/lib/teas";

export async function GET() {
  try {
    const teas = await getTeas();
    return NextResponse.json(
      {
        stocks: teas.map((tea) => ({
          id: tea.id,
          availableStock: tea.availableStock ?? null,
          gramVariants: tea.gramVariants.map((variant) => ({
            weightGrams: variant.weightGrams,
            availableStock: variant.availableStock ?? null,
          })),
        })),
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    console.error("Не удалось получить актуальные остатки товаров.", error);
    return NextResponse.json(
      { error: "Не удалось загрузить остатки товаров." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
