import { describe, expect, it } from "vitest";
import seed from "@/seed/launches.json";
import type { CategoryLimits, FinanceCheck, Launch, Spec, User } from "@/lib/types";
import { failingReasons, financeStatus, overrideStillApplies, runFinanceCheck } from "@/lib/agents/finance";
import { canEditLimits, canOverrideFinance } from "@/lib/rules/permissions";

const limits = seed.limits as unknown as Record<string, CategoryLimits>;
const seedLaunch = (id: string) => seed.launches.find((l) => l.id === id)! as unknown as Launch;
const check = (id: string) => {
  const l = seedLaunch(id);
  return runFinanceCheck(l.spec, limits[l.category]);
};
const latteAt = (price: number, spec: Partial<Spec> = {}) =>
  runFinanceCheck({ ...seedLaunch("L-007").spec, proposedPriceEgp: price, ...spec }, limits.hot_beverage);

describe("Finance agent", () => {
  it("passes Spice White Mocha, Kretze Pretzels and Cheesecake Range", () => {
    expect(check("L-001").result).toBe("pass");
    expect(check("L-002").result).toBe("pass");
    expect(check("L-003").result).toBe("pass");
  });

  it("spec T7: Premium Latte at 175 EGP blocks on margin after 14% VAT, with the numbers", () => {
    const r = latteAt(175);
    expect(r.result).toBe("block");
    expect(r.marginPct).toBe(54.4);
    expect(failingReasons(r)).toMatch(/^Gross margin: 54\.4% against a minimum of 65%/);
  });

  it("spec T2: Premium Latte at 250 EGP blocks on the price band", () => {
    const r = check("L-007");
    expect(r.result).toBe("block");
    expect(r.items.find((i) => i.label === "Price band")?.ok).toBe(false);
  });

  it("blocks a price outside the band even with a good margin", () => {
    const spec = { ...seedLaunch("L-001").spec, proposedPriceEgp: 500 } as Spec;
    const r = runFinanceCheck(spec, limits.hot_beverage);
    expect(r.result).toBe("block");
    expect(r.items.find((i) => i.label === "Price band")?.ok).toBe(false);
  });

  it("blocks a recipe with no costed ingredients", () => {
    const spec = { ...seedLaunch("L-001").spec, ingredients: [] } as Spec;
    expect(runFinanceCheck(spec, limits.hot_beverage).result).toBe("block");
  });
});

describe("Finance override", () => {
  const blocked = latteAt(175);
  const override = {
    userId: "u-finance",
    reason: "Traffic driver",
    at: "2026-12-02T00:00:00Z",
    recordVersion: 1,
    marginPct: blocked.marginPct,
    priceEgp: blocked.priceEgp,
  };

  it("still applies while the numbers are unchanged", () => {
    expect(overrideStillApplies(override, blocked)).toBe(true);
  });

  it("lapses when the price changes", () => {
    const next = latteAt(180);
    expect(next.result).toBe("block");
    expect(overrideStillApplies(override, next)).toBe(false);
  });

  it("doesn't cover a new failing check, such as the budget running out", () => {
    const budget = { launchCostEgp: 500_000, capexEgp: 500_000, pilotStockEgp: 0, limitEgp: 400_000, usedEgp: 0, quarter: "2026-Q4" };
    const both = runFinanceCheck({ ...seedLaunch("L-007").spec, proposedPriceEgp: 175 }, limits.hot_beverage, budget);
    const labels = blocked.items.filter((i) => !i.ok).map((i) => i.label);
    expect(overrideStillApplies({ ...override, blockedItems: labels, launchCostEgp: 500_000 }, both)).toBe(false);
    // An override from before the budget check existed doesn't cover a budget block either.
    expect(overrideStillApplies(override, both)).toBe(false);
  });

  it("is not needed once the check passes", () => {
    // Spec T2: a cheaper build (cost 40 EGP) at 175 EGP clears the 65% floor.
    const cheaper = seedLaunch("L-007").spec.ingredients.map((i) => (i.unit === "g" ? { ...i, unitCostEgp: 0.83334 } : i));
    const next = latteAt(175, { ingredients: cheaper });
    expect(next.result).toBe("pass");
    expect(overrideStillApplies(override, next)).toBe(false);
  });

  it("reports status", () => {
    const base = { ...blocked, checkedAt: "", recordVersion: 1 } as FinanceCheck;
    expect(financeStatus(undefined)).toBe("not_run");
    expect(financeStatus(base)).toBe("block");
    expect(financeStatus({ ...base, override })).toBe("overridden");
    expect(financeStatus({ ...base, result: "pass" })).toBe("pass");
  });

  it("only Finance can override or change the limits, never the Launch Owner or CEO", () => {
    const as = (role: User["role"]) => ({ id: "x", name: "x", role }) as User;
    expect(canOverrideFinance(as("finance"))).toBe(true);
    expect(canOverrideFinance(as("launch_owner"))).toBe(false);
    expect(canOverrideFinance(as("ceo"))).toBe(false);
    expect(canEditLimits(as("finance"))).toBe(true);
    expect(canEditLimits(as("launch_owner"))).toBe(false);
  });
});
