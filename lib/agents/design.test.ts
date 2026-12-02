import { describe, expect, it } from "vitest";
import type { Launch } from "@/lib/types";
import { draftFormulation, priceForMargin } from "@/lib/agents/formulator";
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
    expect(d.notes.join()).toMatch(/Launch Owner chooses the price/);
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
