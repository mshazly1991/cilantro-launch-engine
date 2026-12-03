import { describe, expect, it } from "vitest";
import type { Launch } from "@/lib/types";
import { costLimitEgp, draftFormulation, priceForMargin } from "@/lib/agents/formulator";
import type { SkuFile, Sources } from "@/lib/sources/types";
import { draftForecast } from "@/lib/agents/forecaster";
import { marginPct } from "@/lib/rules/cost";

const food = { minMarginPct: 50, priceBandMinEgp: 80, priceBandMaxEgp: 260 };
const bev = { minMarginPct: 65, priceBandMinEgp: 60, priceBandMaxEgp: 220 };

function launch(over: Partial<Launch> = {}): Launch {
  return {
    id: "L-T",
    ideaId: "I-T",
    name: "Halloumi breakfast wrap",
    category: "food",
    ownerId: "u-owner",
    stage: "design",
    version: 1,
    tier: 2,
    tierReasons: [],
    createdAt: "",
    updatedAt: "",
    spec: {
      description: "",
      ingredients: [],
      equipment: [],
      newCategory: false,
      newPartner: false,
      capexEgp: 0,
      proposedPriceEgp: 145,
      standards: [],
      shelfLifeHours: 0,
      forecastUnitsPerStorePerDay: 0,
    },
    ...over,
  };
}

describe("Formulator", () => {
  it("drafts a recipe from the category base, marks unknown flavours as new, and gives three rising prices", () => {
    const d = draftFormulation(launch(), [], food);
    expect(d.ingredients[0].name).toBe("Bread or wrap");
    const halloumi = d.ingredients.find((i) => i.name.startsWith("Halloumi"))!;
    expect(halloumi).toMatchObject({ isNew: true, supplierIsNew: true });
    expect(d.priceOptions.map((p) => p.label)).toEqual(["Value", "Standard", "Premium"]);
    const prices = d.priceOptions.map((p) => p.priceEgp);
    expect(new Set(prices).size).toBe(3);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    expect(prices.every((p) => p >= food.priceBandMinEgp && p <= food.priceBandMaxEgp)).toBe(true);
    expect(d.notes.join()).toMatch(/Launch Owner chooses the recipe and the price/);
  });

  it("reuses an ingredient we already buy, and the margin of each option is real", () => {
    const other = launch({
      id: "L-O",
      name: "Pistachio Cake",
      category: "dessert",
      spec: { ...launch().spec, ingredients: [{ name: "Pistachio paste", qty: 15, unit: "g", unitCostEgp: 1.2, isNew: false, supplier: "Nuts Co", supplierIsNew: false }] },
    });
    const d = draftFormulation(launch({ name: "Pistachio Latte", category: "hot_beverage" }), [other], bev);
    expect(d.ingredients.find((i) => i.name === "Pistachio paste")).toMatchObject({ isNew: false, supplier: "Nuts Co" });
    const opt = d.priceOptions[1];
    expect(opt.marginPct).toBeCloseTo(marginPct({ ...launch().spec, ingredients: d.ingredients, proposedPriceEgp: opt.priceEgp }), 1);
    expect(priceForMargin(10, 50)).toBeCloseTo(22.8, 5);
  });
});

describe("Formulator: scored recipes (milestone 14)", () => {
  const sku = (name: string, cost: number | null, unit = "g", categories: Launch["category"][] = ["hot_beverage", "cold_beverage"], used = 5) => ({
    code: null,
    name,
    recipeUnit: unit,
    costEgpPerRecipeUnit: cost,
    priceDate: "2026-11-30",
    supplier: null,
    usedInProducts: used,
    categories,
  });
  const skus: SkuFile = {
    source: "Test SKU file",
    pulledAt: "2026-12-03T10:00:00Z",
    priceAsOf: "2026-11-30",
    skus: [
      sku("Espresso Beans", 1.2),
      sku("Full Cream Milk", 0.05, "ml"),
      sku("Oat Milk", 0.12, "ml", ["hot_beverage"], 1),
      sku("Vanilla Ice Cream", 0.3, "g", ["dessert"], 9),
      sku("Ice Cubes", 0.01),
      sku("Pistachio Sauce", 0.9),
      sku("Whipped Cream", 0.2),
      // A finished item counted per piece, and a retail pack no mapped product uses: never a flavour.
      sku("Halloumi Panini", null, "pc", ["food"], 3),
      sku("Pack - Halloumi Gift Box", null, "g", [], 1),
      sku("Rose Syrup", null, "ml", ["cold_beverage"], 2),
    ],
    recipes: [
      { product: "Pistachio Frappe", category: "hot_beverage", lines: [{ sku: "Pistachio Sauce", qty: 30, unit: "g" }, { sku: "Espresso Beans", qty: 18, unit: "g" }] },
      { product: "Pistachio Mocha", category: "hot_beverage", lines: [{ sku: "Pistachio Sauce", qty: 34, unit: "g" }] },
    ],
    notes: [],
  };
  const sources: Sources = { skus };
  const persona = { name: "Test Persona A", why: "Matches \"pistachio\".", source: "Test persona file" };

  it("uses our SKUs, their real cost and the portion our recipes use; skips look-alikes like ice cream", () => {
    const d = draftFormulation(launch({ name: "Pistachio Latte", category: "hot_beverage" }), [], bev, { sources, persona });
    const full = d.recipeOptions!.find((o) => o.label === "Full flavour")!;
    expect(full.ingredients.map((i) => i.name)).toEqual(["Espresso Beans", "Full Cream Milk", "Pistachio Sauce"]);
    expect(full.ingredients.find((i) => i.name === "Pistachio Sauce")).toMatchObject({ qty: 32, unitCostEgp: 0.9, isNew: false });
    expect(full.newItems).toEqual([]);
    expect(d.recipeOptions!.map((o) => o.label)).toEqual(["Full flavour", "Signature"]);
    expect(d.source).toMatch(/^Test SKU file \(prices as of 30 Nov 2026\)/);
    const cold = draftFormulation(launch({ name: "Pistachio Latte", category: "cold_beverage" }), [], bev, { sources });
    expect(cold.recipeOptions![0].ingredients.map((i) => i.name)).toContain("Ice Cubes");
    expect(cold.recipeOptions![0].ingredients.map((i) => i.name)).not.toContain("Vanilla Ice Cream");
  });

  it("offers 'Ready now' when a flavour is missing, scores impact and ease with reasons, and recommends one with the case against", () => {
    const d = draftFormulation(launch({ name: "Pistachio Saffron Latte", category: "hot_beverage" }), [], bev, { sources, persona });
    const [ready, full] = ["Ready now", "Full flavour"].map((l) => d.recipeOptions!.find((o) => o.label === l)!);
    expect(ready.ingredients.some((i) => i.isNew)).toBe(false);
    expect(full.newItems).toEqual(["Saffron (new ingredient)", "a supplier for Saffron"]);
    expect(ready.ease.score).toBeGreaterThan(full.ease.score);
    expect(full.impact.score).toBeGreaterThan(ready.impact.score);
    expect(full.ease.reasons.join()).toMatch(/1 new ingredient/);
    expect(ready.impact.reasons.join()).toMatch(/Delivers 1 of 2 flavours/);
    const rec = d.recipeOptions![d.recommended!];
    expect(d.ingredients).toEqual(rec.ingredients); // the top level is the recommended recipe
    expect(d.caseAgainst!.length).toBeGreaterThan(0);
    expect(d.persona?.name).toBe("Test Persona A");
  });

  it("checks cost against Finance's limit and never recommends an option over it while one is inside", () => {
    expect(costLimitEgp(bev)).toBeCloseTo((220 / 1.14) * 0.35, 1);
    // Limit about EGP 64.9: "Ready now" costs 62.9; the new saffron (at least EGP 5) takes "Full flavour" over it.
    const tight = { ...bev, priceBandMaxEgp: 211 };
    const d = draftFormulation(launch({ name: "Pistachio Saffron Latte", category: "hot_beverage" }), [], tight, { sources });
    const [ready, full] = ["Ready now", "Full flavour"].map((l) => d.recipeOptions!.find((o) => o.label === l)!);
    expect(ready).toMatchObject({ costEgp: 62.9, withinCostLimit: true });
    expect(full.withinCostLimit).toBe(false);
    expect(d.recipeOptions![d.recommended!].label).toBe("Ready now");
    // With nothing inside the limit, the case against says Finance will block it.
    const none = draftFormulation(launch({ name: "Pistachio Saffron Latte", category: "hot_beverage" }), [], { ...bev, priceBandMaxEgp: 40 }, { sources });
    expect(none.caseAgainst!.join()).toMatch(/Finance will block it/);
  });

  it("never uses a finished item or an unused pack as a flavour, and says which costs Finance must confirm", () => {
    const wrap = draftFormulation(launch(), [], food, { sources });
    expect(wrap.ingredients.find((i) => /Halloumi/.test(i.name))).toMatchObject({ name: "Halloumi (to source)", isNew: true });
    const rose = draftFormulation(launch({ name: "Rose Latte", category: "cold_beverage" }), [], bev, { sources });
    const syrup = rose.ingredients.find((i) => i.name === "Rose Syrup")!;
    expect(syrup.isNew).toBe(false);
    expect(rose.notes.join()).toMatch(/Rose Syrup: Zaki has no purchase price, so its cost .* is an estimate/);
    expect(rose.caseAgainst!.join()).toMatch(/1 of \d ingredient costs are sample costs or estimates/);
  });

  it("writes a preparation method from the recipe, leaving food-safety numbers to Quality", () => {
    const d = draftFormulation(launch(), [], food);
    expect(d.prepMethod![0]).toMatch(/^Lay out the bread or wrap/);
    expect(d.prepMethod!.join(" ")).toMatch(/Quality sets the core temperature/);
    expect(d.caseAgainst!.join()).toMatch(/sample data until the SKU list is connected/);
  });
});

describe("Forecaster", () => {
  it("uses the median of comparables, adjusts for price, and gives a range", () => {
    const comp = (id: string, units: number, price: number) =>
      launch({ id, name: id, stage: "design", spec: { ...launch().spec, forecastUnitsPerStorePerDay: units, proposedPriceEgp: price } });
    const others = [comp("A", 10, 145), comp("B", 14, 145), comp("C", 30, 145)];
    const f = draftForecast(launch(), others, 50, "2026-12-02");
    expect(f.comparables.map((c) => c.launchId)).toEqual(["A", "B", "C"]);
    expect(f.method).toMatch(/Median of 3/);
    expect(f.adjustments.some((a) => a.label.startsWith("Price"))).toBe(false); // same price as the comparables
    expect(f.low).toBeLessThan(f.unitsPerStorePerDay);
    // A dearer product sells less.
    const dear = draftForecast(launch({ spec: { ...launch().spec, proposedPriceEgp: 190 } }), others, 50, "2026-12-02");
    expect(dear.unitsPerStorePerDay).toBeLessThan(f.unitsPerStorePerDay);
    expect(dear.adjustments[0].pct).toBeLessThan(0);
  });

  it("with no comparables, starts from the category's typical new item and says so", () => {
    const f = draftForecast(launch(), [], 50, "2026-12-02");
    expect(f.comparables).toHaveLength(0);
    expect(f.method).toMatch(/No comparable products/);
  });
});
