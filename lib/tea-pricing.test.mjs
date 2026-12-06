import assert from "node:assert/strict";
import test from "node:test";
import {
  getMoyskladGramPriceRows,
  getStockUnitsPerTea,
  isTeaWeightOptionAvailable,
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

test("weight options require enough unreserved stock in their own pool", () => {
  const portion = getTeaWeightOptions(tea).find(
    (option) => option.weightGrams === 25,
  );
  assert.ok(portion);
  assert.equal(
    isTeaWeightOptionAvailable(
      { ...tea, looseStock: 24 },
      portion,
      { cake: 0, loose: 0 },
    ),
    false,
  );
  assert.equal(
    isTeaWeightOptionAvailable(
      { ...tea, looseStock: 25 },
      portion,
      { cake: 0, loose: 25 },
    ),
    false,
  );
  assert.equal(
    isTeaWeightOptionAvailable(
      { ...tea, looseStock: 25 },
      portion,
      { cake: 0, loose: 0 },
    ),
    true,
  );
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

test("gram pricing keeps the package total exact in MoySklad", () => {
  assert.deepEqual(getMoyskladGramPriceRows(25, 5_500, 1), [
    { quantity: 25, priceKopecks: 220 },
  ]);
  assert.deepEqual(getMoyskladGramPriceRows(30, 10_000, 1), [
    { quantity: 10, priceKopecks: 334 },
    { quantity: 20, priceKopecks: 333 },
  ]);
});

test("gram pricing scales quantities and amounts for multiple packs", () => {
  const rows = getMoyskladGramPriceRows(30, 10_000, 2);
  assert.equal(rows.reduce((sum, row) => sum + row.quantity, 0), 60);
  assert.equal(
    rows.reduce((sum, row) => sum + row.quantity * row.priceKopecks, 0),
    20_000,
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