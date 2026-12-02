import type { Tea } from "@/data/teas";

export type TeaWeightOption = {
  weightGrams: number;
  price: number;
  isWholeCake: boolean;
};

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

export function getStockUnitsPerTea(tea: Tea, weightGrams?: number): number {
  if (!tea.sellByWeight) return 1;
  if (!tea.wholeWeightGrams || !weightGrams) return Number.POSITIVE_INFINITY;
  return weightGrams / tea.wholeWeightGrams;
}

export function getTeaStockUsage(
  tea: Tea,
  items: readonly { quantity: number; weightGrams?: number }[],
): number {
  return items.reduce(
    (sum, item) =>
      sum + item.quantity * getStockUnitsPerTea(tea, item.weightGrams),
    0,
  );
}
