import assert from "node:assert/strict";
import test from "node:test";
import {
  getStockUnitsPerTea,
  getTeaStockUsage,
  getTeaPrice,
  getTeaWeightOptions,
} from "./tea-pricing.ts";

const tea = {
  id: 1,
  moyskladAssortmentId: "assortment-id",
  type: "Блины",
  name: "Блин",
  shortDesc: "",
  price: "200",
  discountPercent: 20,
  unit: "шт",
  description: "",
  details: [],
  images: [],
  sellByWeight: true,
  wholeWeightGrams: 100,
  gramVariants: [
    { weightGrams: 25, price: 55 },
    { weightGrams: 50, price: 90 },
  ],
  isActive: true,
  sortOrder: 0,
};

test("whole-cake discount does not reduce portion prices", () => {
  assert.equal(getTeaPrice(tea, 100), 160);
  assert.equal(getTeaPrice(tea, 25), 55);
  assert.equal(getTeaPrice(tea, 50), 90);
});

test("weight options map to fractions of one MoySklad cake", () => {
  assert.deepEqual(
    getTeaWeightOptions(tea).map((option) => [
      option.weightGrams,
      option.price,
      option.isWholeCake,
    ]),
    [
      [100, 160, true],
      [25, 55, false],
      [50, 90, false],
    ],
  );
  assert.equal(getStockUnitsPerTea(tea, 100), 1);
  assert.equal(getStockUnitsPerTea(tea, 25), 0.25);
  assert.equal(getStockUnitsPerTea(tea, 50), 0.5);
  assert.equal(
    getTeaStockUsage(tea, [
      { weightGrams: 25, quantity: 2 },
      { weightGrams: 50, quantity: 1 },
    ]),
    1,
  );
});
