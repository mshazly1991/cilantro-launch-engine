import { describe, expect, it } from "vitest";
import type { Launch, Role, SetupChangeList, Store, User } from "@/lib/types";
import { canApproveSetup, canRequestSetup, checkChangeList, liveStoreIds, nextSetupStep } from "@/lib/rules/setup";
import { prepareChangeList } from "@/lib/agents/setup";

const as = (role: Role): User => ({ id: `u-${role}`, name: role, role });
const stores: Store[] = [1, 2, 3, 4, 5].flatMap((a) => [
  { id: `S${a}a`, name: `Area ${a} A`, area: a },
  { id: `S${a}b`, name: `Area ${a} B`, area: a },
]);
const today = "2026-12-02";

const launch = (over: Partial<Launch> = {}): Launch =>
  ({
    id: "L-X",
    name: "Test Latte",
    stage: "prepare",
    version: 3,
    spec: { ingredients: [{ name: "Milk", qty: 200, unitCostEgp: 0.05 }], proposedPriceEgp: 120 },
    pilotDesign: { testStoreIds: ["S1a", "S2a"], controlStoreIds: ["S1b", "S2b"] },
    packs: { it_erp: { status: "approved", recordVersion: 3 } },
    ...over,
  }) as unknown as Launch;

const prepared = (l: Launch, day = today): SetupChangeList => ({
  ...prepareChangeList(l, nextSetupStep(l, stores, day)!, stores),
  id: "su-1",
  requestedBy: "u-it_erp",
  preparedAt: "",
  status: "prepared",
});

describe("Setup agent (milestone 8, Level 2)", () => {
  it("pilot: ERP, POS and app for the test stores only; never a control store, never Talabat", () => {
    const list = prepared(launch());
    expect(list.phase).toBe("pilot");
    expect(list.changes.map((c) => c.system)).toEqual(["ERP", "POS", "Cilantro app"]);
    expect(list.approvedStoreIds).toEqual(["S1a", "S2a"]);
    expect(list.preparedBy).toBe("agent:setup");
    expect(checkChangeList(list, launch())).toBeUndefined();
  });

  it("IT or the Launch Owner asks, and only once the IT pack is approved for this version", () => {
    const step = nextSetupStep(launch(), stores, today);
    expect(canRequestSetup(as("it_erp"), launch(), step).ok).toBe(true);
    expect(canRequestSetup(as("launch_owner"), launch(), step).ok).toBe(true);
    expect(canRequestSetup(as("marcom"), launch(), step).ok).toBe(false);
    const stale = launch({ packs: { it_erp: { status: "approved", recordVersion: 2 } } } as unknown as Partial<Launch>);
    expect(canRequestSetup(as("it_erp"), stale, step).why).toMatch(/IT and ERP pack/);
  });

  it("only IT approves; the Launch Owner who asked can't", () => {
    const l = launch();
    const list = prepared(l);
    expect(canApproveSetup(as("it_erp"), l, list, today).ok).toBe(true);
    expect(canApproveSetup(as("launch_owner"), l, list, today).ok).toBe(false);
    expect(canApproveSetup(as("ceo"), l, list, today).ok).toBe(false);
    expect(canApproveSetup(as("it_erp"), { ...l, version: 4 }, list, today).why).toMatch(/record changed/);
  });

  it("refuses any change that reaches a store outside the plan, a control store, or Talabat in the pilot", () => {
    const l = launch();
    const outside = prepared(l);
    outside.changes[1].storeIds = [...outside.changes[1].storeIds, "S5a"];
    expect(canApproveSetup(as("it_erp"), l, outside, today).why).toMatch(/outside the approved plan: S5a/);
    const control = prepared(l);
    control.approvedStoreIds = [...control.approvedStoreIds, "S1b"];
    control.changes[1].storeIds = [...control.changes[1].storeIds, "S1b"];
    expect(checkChangeList(control, l)).toMatch(/control store/);
    const talabat = prepared(l);
    talabat.changes.push({ system: "Talabat", action: "x", storeIds: ["S1a"] });
    expect(checkChangeList(talabat, l)).toMatch(/Scale/);
  });

  it("rollout: one area a week, all three channels; area 2 can't be applied before on-menu day 7", () => {
    const pilot = { ...prepared(launch()), status: "applied" as const };
    const live = launch({ stage: "rollout", rolloutStartedAt: "2026-12-01T08:00:00Z", setup: [pilot] });
    const a1 = prepared(live);
    expect(a1).toMatchObject({ phase: "area", area: 1, week: 1, effectiveDate: "2026-12-01", approvedStoreIds: ["S1a", "S1b"] });
    expect(a1.changes.map((c) => c.system)).toEqual(["POS", "Cilantro app", "Talabat"]);
    expect(canApproveSetup(as("it_erp"), live, a1, today).ok).toBe(true);
    const after1 = { ...live, setup: [pilot, { ...a1, status: "applied" as const }] } as Launch;
    const a2 = prepared(after1);
    expect(a2).toMatchObject({ area: 2, week: 2, effectiveDate: "2026-12-08" });
    expect(canApproveSetup(as("it_erp"), after1, a2, today).why).toMatch(/week 2/);
    expect(canApproveSetup(as("it_erp"), { ...after1, liveClockOffsetDays: 7 }, a2, today).ok).toBe(true);
    expect(liveStoreIds(after1, stores, today).sort()).toEqual(["S1a", "S1b", "S2a"]);
  });
});
