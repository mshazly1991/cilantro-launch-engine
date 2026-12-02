import { describe, expect, it } from "vitest";
import type { Launch, Role, Spec, User } from "@/lib/types";
import { canOverrideCapacity, capacityStatus, runCapacityCheck } from "@/lib/rules/capacity";
import { canCompleteCloseOut, canConfirmEarlyStop, canPublish, closeOutTasks } from "@/lib/rules/closeout";
import type { Readout } from "@/lib/rules/pilot";

const as = (role: Role): User => ({ id: `u-${role}`, name: role, role });

const spec = (over: Partial<Spec> = {}): Spec => ({
  description: "",
  ingredients: [],
  equipment: [{ name: "Espresso machine", isNew: false }],
  newCategory: false,
  newPartner: false,
  capexEgp: 0,
  proposedPriceEgp: 100,
  standards: [],
  shelfLifeHours: 0,
  forecastUnitsPerStorePerDay: 10,
  prepSeconds: 45,
  ...over,
});

describe("Ops capacity agent (spec T11)", () => {
  it("passes a quick build on existing kit", () => {
    expect(runCapacityCheck(spec()).result).toBe("pass");
  });
  it("blocks prep time over 90 seconds, a missing prep time, or new equipment", () => {
    const slow = runCapacityCheck(spec({ prepSeconds: 120 }));
    expect(slow.result).toBe("block");
    expect(slow.items[0].detail).toMatch(/120 seconds/);
    expect(runCapacityCheck(spec({ prepSeconds: 0 })).result).toBe("block");
    expect(runCapacityCheck(spec({ equipment: [{ name: "Cookie oven", isNew: true }] })).result).toBe("block");
  });
  it("only Ops Excellence overrides it, never the owner, Finance or the CEO", () => {
    expect(canOverrideCapacity(as("ops_excellence"))).toBe(true);
    for (const r of ["launch_owner", "finance", "ceo"] as Role[]) expect(canOverrideCapacity(as(r))).toBe(false);
    expect(capacityStatus({ result: "block", items: [], checkedAt: "", recordVersion: 1 })).toBe("block");
  });
});

const launch = (over: Partial<Launch> = {}): Launch =>
  ({ id: "L-X", name: "X", stage: "prepare", version: 3, spec: spec(), ...over }) as Launch;

describe("publish (spec T30)", () => {
  it("only IT publishes, in Prepare, after the IT pack is approved at this version", () => {
    const approved = { packs: { it_erp: { status: "approved", recordVersion: 3 } } } as unknown as Partial<Launch>;
    expect(canPublish(as("it_erp"), launch()).ok).toBe(false);
    expect(canPublish(as("launch_owner"), launch(approved)).ok).toBe(false);
    expect(canPublish(as("it_erp"), launch(approved)).ok).toBe(true);
    expect(canPublish(as("it_erp"), launch({ ...approved, published: { userId: "u", at: "", channels: [] } })).ok).toBe(false);
  });
});

describe("early stop (spec T17)", () => {
  const hit = { stop: { understood: true, triggered: true, triggeredOnDay: 5, longestRun: 3 } } as Readout;
  const quiet = { stop: { understood: true, triggered: false, longestRun: 0 } } as Readout;
  it("Ops Excellence confirms it once the stop rule is hit; nobody else", () => {
    const l = launch({ stage: "pilot" });
    expect(canConfirmEarlyStop(as("ops_excellence"), l, hit).ok).toBe(true);
    expect(canConfirmEarlyStop(as("ops_excellence"), l, quiet).ok).toBe(false);
    expect(canConfirmEarlyStop(as("launch_owner"), l, hit).ok).toBe(false);
    expect(canConfirmEarlyStop(as("ceo"), l, hit).ok).toBe(false);
  });
});

describe("close-out (spec T34)", () => {
  it("IT deactivates in 1 day, Supply Chain clears stock in 3; each marks only its own", () => {
    const tasks = closeOutTasks("2026-12-02T10:00:00Z");
    expect(tasks.map((t) => [t.role, t.dueDate])).toEqual([
      ["it_erp", "2026-12-03"],
      ["supply", "2026-12-05"],
    ]);
    const l = launch({ stage: "stopped", closeOut: tasks });
    expect(canCompleteCloseOut(as("it_erp"), l, "deactivate").ok).toBe(true);
    expect(canCompleteCloseOut(as("supply"), l, "deactivate").ok).toBe(false);
    expect(canCompleteCloseOut(as("supply"), l, "clear_stock").ok).toBe(true);
    expect(canCompleteCloseOut(as("launch_owner"), l, "clear_stock").ok).toBe(false);
  });
});
