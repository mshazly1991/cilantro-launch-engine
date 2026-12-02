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

describe("Finance agent", () => {
  it("passes Spice White Mocha, Kretze Pretzels and Cheesecake Range", () => {
    expect(check("L-001").result).toBe("pass");
    expect(check("L-002").result).toBe("pass");
    expect(check("L-003").result).toBe("pass");
  });

  it("blocks Fresh-baked Cookies on margin, with the numbers", () => {
    const r = check("L-004");
    expect(r.result).toBe("block");
    expect(r.marginPct).toBe(56);
    expect(failingReasons(r)).toBe("Gross margin: 56.0% against a minimum of 62%");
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
  const blocked = check("L-004");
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
    const l = seedLaunch("L-004");
    const next = runFinanceCheck({ ...l.spec, proposedPriceEgp: 52 }, limits.bakery);
    expect(next.result).toBe("block");
    expect(overrideStillApplies(override, next)).toBe(false);
  });

  it("is not needed once the check passes", () => {
    const l = seedLaunch("L-004");
    const next = runFinanceCheck({ ...l.spec, proposedPriceEgp: 65 }, limits.bakery);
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
