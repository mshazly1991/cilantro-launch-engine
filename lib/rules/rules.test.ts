import { describe, expect, it } from "vitest";
import seed from "@/seed/launches.json";
import type { CategoryLimits, Launch, Spec, User } from "@/lib/types";
import { computeTier } from "@/lib/rules/tier";
import { bomCostEgp, marginPct, priceWithinBand } from "@/lib/rules/cost";
import { portfolioMix } from "@/lib/rules/mix";
import { canEditSpec } from "@/lib/rules/permissions";

const limits = seed.limits as unknown as Record<string, CategoryLimits>;
const seedLaunch = (id: string) => seed.launches.find((l) => l.id === id)! as unknown as Launch;
const bandFor = (l: Launch) => limits[l.category];

const baseSpec = (): Spec => ({
  description: "",
  ingredients: [{ name: "Milk", isNew: false, supplier: "Existing", supplierIsNew: false, qty: 200, unit: "ml", unitCostEgp: 0.05 }],
  equipment: [{ name: "Espresso machine", isNew: false }],
  newCategory: false,
  newPartner: false,
  capexEgp: 0,
  proposedPriceEgp: 100,
  standards: [],
  shelfLifeHours: 0,
  forecastUnitsPerStorePerDay: 0,
});
const hotBand = limits.hot_beverage;

describe("tiering", () => {
  it("matches the expected tier for every sample launch", () => {
    expect(computeTier(seedLaunch("L-001").spec, bandFor(seedLaunch("L-001"))).tier).toBe(1);
    expect(computeTier(seedLaunch("L-002").spec, bandFor(seedLaunch("L-002"))).tier).toBe(2);
    expect(computeTier(seedLaunch("L-003").spec, bandFor(seedLaunch("L-003"))).tier).toBe(3);
    expect(computeTier(seedLaunch("L-004").spec, bandFor(seedLaunch("L-004"))).tier).toBe(3);
    expect(computeTier(seedLaunch("L-007").spec, bandFor(seedLaunch("L-007"))).tier).toBe(3);
    // Spec T7: the Premium Latte at 175 EGP sits in the band and is a Tier 1 variation.
    expect(computeTier({ ...seedLaunch("L-007").spec, proposedPriceEgp: 175 }, bandFor(seedLaunch("L-007"))).tier).toBe(1);
  });

  it("moves 1 → 2 when an ingredient becomes new, and says why", () => {
    const spec = baseSpec();
    expect(computeTier(spec, hotBand).tier).toBe(1);
    spec.ingredients[0].isNew = true;
    const r = computeTier(spec, hotBand);
    expect(r.tier).toBe(2);
    expect(r.reasons).toContain("New ingredient: Milk");
  });

  it("treats a new supplier alone as tier 2", () => {
    const spec = baseSpec();
    spec.ingredients[0].supplierIsNew = true;
    expect(computeTier(spec, hotBand).tier).toBe(2);
  });

  it("goes to tier 3 for new equipment even with existing ingredients", () => {
    const spec = baseSpec();
    spec.equipment[0].isNew = true;
    expect(computeTier(spec, hotBand).tier).toBe(3);
  });

  it("goes to tier 3 when the price is outside the category band", () => {
    const spec = baseSpec();
    spec.proposedPriceEgp = hotBand.priceBandMaxEgp + 1;
    const r = computeTier(spec, hotBand);
    expect(r.tier).toBe(3);
    expect(r.reasons[0]).toMatch(/outside the band/);
  });

  it("tier 3 wins over tier 2 reasons", () => {
    const spec = baseSpec();
    spec.ingredients[0].isNew = true;
    spec.capexEgp = 1000;
    expect(computeTier(spec, hotBand).tier).toBe(3);
  });
});

describe("cost", () => {
  it("computes BOM cost and margin on the price without 14% VAT", () => {
    const spec = seedLaunch("L-001").spec;
    expect(bomCostEgp(spec)).toBe(26.8);
    expect(marginPct(spec)).toBe(74.54);
    // Spec T7: cost 70, price 175 incl. VAT → net 153.51 → 54.4%.
    expect(marginPct({ ...seedLaunch("L-007").spec, proposedPriceEgp: 175 })).toBeCloseTo(54.4, 1);
  });

  it("returns 0 margin without a price", () => {
    const spec = baseSpec();
    spec.proposedPriceEgp = 0;
    expect(marginPct(spec)).toBe(0);
  });

  it("checks the price band inclusively", () => {
    const spec = baseSpec();
    spec.proposedPriceEgp = hotBand.priceBandMinEgp;
    expect(priceWithinBand(spec, hotBand)).toBe(true);
  });
});

describe("portfolio mix", () => {
  const mk = (tier: 1 | 2 | 3, stage: Launch["stage"] = "design") => ({ tier, stage }) as Launch;

  it("counts active launches only and warns when there are no bets", () => {
    const r = portfolioMix([mk(1), mk(1), mk(2), mk(3, "stopped")]);
    expect(r.total).toBe(3);
    expect(r.counts).toEqual({ 1: 2, 2: 1, 3: 0 });
    expect(r.warnings.some((w) => w.includes("No bets"))).toBe(true);
  });

  it("warns when variations exceed 70%", () => {
    const r = portfolioMix([mk(1), mk(1), mk(1), mk(1), mk(3)]);
    expect(r.pct[1]).toBe(80);
    expect(r.warnings.some((w) => w.includes("above 70%"))).toBe(true);
  });
});

describe("permissions", () => {
  const owner: User = { id: "u1", name: "Owner", role: "launch_owner" };
  const finance: User = { id: "u2", name: "Finance", role: "finance" };
  const launch = { lockedAt: undefined } as Launch;

  it("lets only a Launch Owner edit an unlocked record", () => {
    expect(canEditSpec(owner, launch)).toBe(true);
    expect(canEditSpec(finance, launch)).toBe(false);
  });

  it("blocks edits after Spec lock", () => {
    expect(canEditSpec(owner, { ...launch, lockedAt: "2026-12-01" })).toBe(false);
  });
});
