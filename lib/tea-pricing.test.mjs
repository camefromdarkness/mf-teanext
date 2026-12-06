import assert from "node:assert/strict";
import test from "node:test";
import {
  getStockUnitsPerTea,
  getTeaStockPool,
  getTeaStockUsageByPool,
  getTeaPrice,
  getTeaWeightOptions,
} from "./tea-pricing.ts";

const tea = {
  id: 1,
  moyskladAssortmentId: "cake-assortment-id",
  looseAssortmentId: "loose-assortment-id",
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

test("weight options cover the whole cake and every portion", () => {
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
});

test("whole cakes draw from the cake pool in pieces", () => {
  assert.equal(getTeaStockPool(tea, 100), "cake");
  assert.equal(getStockUnitsPerTea(tea, 100), 1);
});

test("portions draw from the loose pool in grams", () => {
  assert.equal(getTeaStockPool(tea, 25), "loose");
  assert.equal(getTeaStockPool(tea, 50), "loose");
  assert.equal(getStockUnitsPerTea(tea, 25), 25);
  assert.equal(getStockUnitsPerTea(tea, 50), 50);
});

test("cart usage is split between independent stock pools", () => {
  assert.deepEqual(
    getTeaStockUsageByPool(tea, [
      { weightGrams: 100, quantity: 2 },
      { weightGrams: 25, quantity: 2 },
      { weightGrams: 50, quantity: 1 },
    ]),
    { cake: 2, loose: 100 },
  );
});

test("plain teas always use the cake pool", () => {
  const plainTea = { ...tea, sellByWeight: false, wholeWeightGrams: null, gramVariants: [] };
  assert.equal(getTeaStockPool(plainTea), "cake");
  assert.equal(getStockUnitsPerTea(plainTea), 1);
  assert.deepEqual(getTeaStockUsageByPool(plainTea, [{ quantity: 3 }]), {
    cake: 3,
    loose: 0,
  });
});