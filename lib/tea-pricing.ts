import type { Tea } from "@/data/teas";

export type TeaWeightOption = {
  weightGrams: number;
  price: number;
  isWholeCake: boolean;
};

export type TeaStockPool = "cake" | "loose";

export type TeaStockUsage = Record<TeaStockPool, number>;

export type MoyskladPriceRow = {
  quantity: number;
  priceKopecks: number;
};

export function emptyTeaStockUsage(): TeaStockUsage {
  return { cake: 0, loose: 0 };
}

export function getMoyskladGramPriceRows(
  gramsPerPack: number,
  packPriceKopecks: number,
  packQuantity: number,
): MoyskladPriceRow[] {
  if (
    !Number.isSafeInteger(gramsPerPack) ||
    gramsPerPack < 1 ||
    !Number.isSafeInteger(packPriceKopecks) ||
    packPriceKopecks < 0 ||
    !Number.isSafeInteger(packQuantity) ||
    packQuantity < 1
  ) {
    throw new RangeError("Некорректные данные для расчёта цены фасовки в МойСклад.");
  }

  const totalGrams = gramsPerPack * packQuantity;
  const totalPriceKopecks = packPriceKopecks * packQuantity;
  if (
    !Number.isSafeInteger(totalGrams) ||
    !Number.isSafeInteger(totalPriceKopecks)
  ) {
    throw new RangeError("Сумма или вес заказа превышает допустимое значение.");
  }

  const pricePerGramKopecks = Math.floor(totalPriceKopecks / totalGrams);
  const gramsAtHigherPrice = totalPriceKopecks % totalGrams;
  const rows: MoyskladPriceRow[] = [];

  if (gramsAtHigherPrice > 0) {
    rows.push({
      quantity: gramsAtHigherPrice,
      priceKopecks: pricePerGramKopecks + 1,
    });
  }
  if (totalGrams > gramsAtHigherPrice) {
    rows.push({
      quantity: totalGrams - gramsAtHigherPrice,
      priceKopecks: pricePerGramKopecks,
    });
  }

  return rows;
}

export function getTeaWeightOptions(tea: Tea): TeaWeightOption[] {
  if (!tea.sellByWeight || !tea.wholeWeightGrams) return [];

  return [
    {
      weightGrams: tea.wholeWeightGrams,
      price: getTeaPrice(tea, tea.wholeWeightGrams),
      isWholeCake: true,
    },
    ...tea.gramVariants.map((variant) => ({
      weightGrams: variant.weightGrams,
      price: variant.price,
      isWholeCake: false,
    })),
  ];
}

export function getTeaOriginalPrice(tea: Tea, weightGrams?: number): number {
  if (!tea.sellByWeight) return Number(tea.price);
  if (weightGrams === tea.wholeWeightGrams) return Number(tea.price);
  return tea.gramVariants.find((variant) => variant.weightGrams === weightGrams)
    ?.price ?? 0;
}

export function getTeaPrice(tea: Tea, weightGrams?: number): number {
  if (!tea.sellByWeight) {
    return Math.round(Number(tea.price) * (1 - tea.discountPercent / 100));
  }
  if (weightGrams === tea.wholeWeightGrams) {
    return Math.round(Number(tea.price) * (1 - tea.discountPercent / 100));
  }
  return tea.gramVariants.find((variant) => variant.weightGrams === weightGrams)
    ?.price ?? 0;
}

// Which MoySklad stock position serves this line: the whole-cake item
// (counted in pieces) or the loose tea item (counted in grams).
export function getTeaStockPool(
  tea: Tea,
  weightGrams?: number,
): TeaStockPool | null {
  if (!tea.sellByWeight) return "cake";
  if (!tea.wholeWeightGrams || !weightGrams) return null;
  return weightGrams === tea.wholeWeightGrams ? "cake" : "loose";
}

// How many stock units (pieces for a cake, grams for loose tea) one sold
// unit of this line consumes.
export function getStockUnitsPerTea(tea: Tea, weightGrams?: number): number {
  if (!tea.sellByWeight) return 1;
  if (!tea.wholeWeightGrams || !weightGrams) return Number.POSITIVE_INFINITY;
  return weightGrams === tea.wholeWeightGrams ? 1 : weightGrams;
}

export function isTeaWeightOptionAvailable(
  tea: Tea,
  option: TeaWeightOption,
  usage: TeaStockUsage,
): boolean {
  const pool = option.isWholeCake ? "cake" : "loose";
  const stock = option.isWholeCake ? tea.availableStock : tea.looseStock;
  return (
    typeof stock === "number" &&
    Number.isFinite(stock) &&
    stock - usage[pool] + 1e-8 >=
      getStockUnitsPerTea(tea, option.weightGrams)
  );
}

// Splits cart usage by stock pool so whole cakes and loose tea never
// compete for the same balance.
export function getTeaStockUsageByPool(
  tea: Tea,
  items: readonly { quantity: number; weightGrams?: number }[],
): TeaStockUsage {
  const usage = emptyTeaStockUsage();
  for (const item of items) {
    const pool = getTeaStockPool(tea, item.weightGrams);
    if (!pool) continue;
    usage[pool] += item.quantity * getStockUnitsPerTea(tea, item.weightGrams);
  }
  return usage;
}