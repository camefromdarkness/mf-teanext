import { NextResponse, connection } from "next/server";
import { getTeas } from "@/lib/teas";

export async function GET() {
  await connection();
  try {
    const teas = await getTeas();
    return NextResponse.json(
      {
        stocks: teas.map((tea) => ({
          id: tea.id,
          availableStock: tea.availableStock ?? null,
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
