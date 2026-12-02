import { describe, expect, it } from "vitest";
import type { GuardianFlag, Launch, Role, Store, User } from "@/lib/types";
import { scanDay, SPIKE_FACTOR, MIN_COVER_DAYS } from "@/lib/agents/guardian";
import { canResolveFlag } from "@/lib/rules/guardian";

const as = (role: Role): User => ({ id: `u-${role}`, name: role, role });
const stores: Store[] = Array.from({ length: 10 }, (_, i) => ({ id: `S${i + 1}`, name: `Store ${i + 1}`, area: Math.floor(i / 2) + 1 }));
const launch = {
  id: "L-G",
  name: "Guarded Latte",
  stage: "rollout",
  spec: {
    forecastUnitsPerStorePerDay: 40,
    standards: [{ attribute: "Drink temperature", target: 65, tolerance: 3, unit: "°C" }],
  },
} as unknown as Launch;
const ids = stores.map((s) => s.id);
const days = Array.from({ length: 90 }, (_, i) => i);
const all = days.flatMap((d) => scanDay(launch, stores, ids, d, 2));

describe("Guardian agent (milestone 8, Level 3)", () => {
  it("is deterministic and checks only the stores it is given", () => {
    expect(scanDay(launch, stores, ids, 12, 2)).toEqual(scanDay(launch, stores, ids, 12, 2));
    expect(days.flatMap((d) => scanDay(launch, stores, ["S1"], d, 2)).every((f) => f.storeId === "S1")).toBe(true);
    expect(scanDay(launch, stores, [], 12, 2)).toEqual([]);
  });

  it("flags all three kinds over 90 days, each with evidence, the standard and a sample-data source", () => {
    for (const kind of ["complaints", "stock", "audit"] as const) expect(all.some((f) => f.kind === kind)).toBe(true);
    for (const f of all) {
      expect(f.evidence).toMatch(/Store \d+/);
      expect(f.source).toMatch(/sample data/);
      expect(f.standard.length).toBeGreaterThan(10);
    }
    // Rare, not noise: well under one flag per store per week.
    expect(all.length).toBeLessThan(ids.length * 90 * 0.1);
  });

  it("flags only real breaches of the standard", () => {
    for (const f of all.filter((x) => x.kind === "complaints")) {
      const [, count, units, rate] = f.evidence.match(/: (\d+) complaints? on about ([\d,]+) units .*, ([\d.]+) per 1,000/)!;
      expect(Number(rate)).toBeGreaterThanOrEqual(2 * SPIKE_FACTOR);
      expect(Math.abs((Number(count) / Number(units.replace(/,/g, ""))) * 1000 - Number(rate))).toBeLessThan(0.06); // the rate matches the count
    }
    for (const f of all.filter((x) => x.kind === "stock")) expect(Number(f.evidence.match(/: ([\d.]+) days/)![1])).toBeLessThan(MIN_COVER_DAYS);
    for (const f of all.filter((x) => x.kind === "audit")) expect(Math.abs(Number(f.evidence.match(/measured ([\d.]+)/)![1]) - 65)).toBeGreaterThan(3);
    expect(all.find((f) => f.kind === "stock")!.ownerRole).toBe("supply");
    expect(all.find((f) => f.kind === "audit")!.ownerRole).toBe("quality");
  });

  it("only the owning team (or Ops Excellence, not for stock) closes a flag; never the Launch Owner or the CEO", () => {
    const flag = (kind: GuardianFlag["kind"], ownerRole: Role): GuardianFlag => ({
      id: kind, kind, storeId: "S1", day: 3, evidence: "", standard: "", source: "", ownerRole, raisedAt: "", status: "open",
    });
    const l = { ...launch, guardianFlags: [flag("complaints", "quality"), flag("stock", "supply")] } as Launch;
    expect(canResolveFlag(as("quality"), l, "complaints").ok).toBe(true);
    expect(canResolveFlag(as("ops_excellence"), l, "complaints").ok).toBe(true);
    expect(canResolveFlag(as("launch_owner"), l, "complaints").ok).toBe(false);
    expect(canResolveFlag(as("ceo"), l, "complaints").ok).toBe(false);
    expect(canResolveFlag(as("supply"), l, "stock").ok).toBe(true);
    expect(canResolveFlag(as("ops_excellence"), l, "stock").ok).toBe(false);
  });
});
