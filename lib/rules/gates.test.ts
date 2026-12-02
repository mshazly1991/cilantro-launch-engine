import { describe, expect, it } from "vitest";
import seed from "@/seed/launches.json";
import type { Approval, GateState, Launch, Role, Store, User } from "@/lib/types";
import {
  canDecide,
  canOverrule,
  canPropose,
  emptyGates,
  evaluateGate,
  gateChecks,
  pilotDesignAccess,
  requiredSeats,
  type GateContext,
} from "@/lib/rules/gates";

const as = (role: Role, id = `u-${role}`): User => ({ id, name: role, role });
const stores = seed.stores as Store[];
const ctx = (others: Launch[] = []): GateContext => ({ others, stores, maxLivePilotsPerArea: 2, today: "2026-12-02", menuSlots: 3 });

const pilot = {
  testStoreIds: ["S05"],
  controlStoreIds: ["S07"],
  startDate: "",
  durationDays: 14,
  thresholds: [{ metric: "attachment_pct" as const, operator: ">=" as const, value: 3 }],
  stopRule: "Complaints above 5 per 1,000 units",
};

function launch(over: Partial<Launch> = {}): Launch {
  return {
    id: "L-X",
    ideaId: "I-X",
    name: "Test",
    category: "bakery",
    ownerId: "u-owner",
    stage: "design",
    tier: 2,
    tierReasons: [],
    version: 3,
    createdAt: "",
    updatedAt: "",
    spec: {
      description: "",
      ingredients: [{ name: "Dough", isNew: true, supplier: "S", supplierIsNew: true, qty: 1, unit: "pc", unitCostEgp: 10 }],
      equipment: [],
      newCategory: false,
      newPartner: false,
      capexEgp: 0,
      proposedPriceEgp: 60,
      standards: [{ attribute: "Weight", target: 100, tolerance: 5, unit: "g" }],
      shelfLifeHours: 8,
      forecastUnitsPerStorePerDay: 10,
    },
    financeCheck: { result: "pass", items: [], costEgp: 10, marginPct: 83, priceEgp: 60, checkedAt: "", recordVersion: 3 },
    capacityCheck: { result: "pass", items: [], checkedAt: "", recordVersion: 3 },
    tasteTest: { result: "good", note: "", date: "2026-11-30", recordedBy: "u-owner" },
    customerTest: { score: 8, people: 30, note: "", date: "2026-11-30", recordedBy: "u-owner" },
    pilotDesign: pilot,
    gates: emptyGates(),
    ...over,
  };
}

const owner = as("launch_owner", "u-owner");

function inReview(l: Launch, gate: "G1" | "G2" | "G3" = "G1"): Launch {
  l.gates![gate] = { ...l.gates![gate], status: "in_review", round: 1, proposedBy: owner.id };
  return l;
}

function vote(state: GateState, role: Role, decision: "approve" | "veto", over: Partial<Approval> = {}) {
  state.approvals.push({ id: role, round: state.round, userId: `u-${role}`, role, decision, reason: "", recordVersion: 3, at: "", ...over });
}

describe("seats by tier", () => {
  it("Tier 1 Spec lock needs only Quality; Tier 2 the council; Tier 3 adds the CEO", () => {
    expect(requiredSeats("G1", 1)).toEqual(["quality"]);
    expect(requiredSeats("G1", 2)).toEqual(["ops_excellence", "marcom", "quality"]);
    expect(requiredSeats("G1", 3)).toContain("ceo");
  });
  it("Go-live is Ops Excellence, plus the CEO for bets", () => {
    expect(requiredSeats("G2", 1)).toEqual(["ops_excellence"]);
    expect(requiredSeats("G2", 3)).toEqual(["ops_excellence", "ceo"]);
  });
  it("spec T1: the bet decision is the owner alone for Tier 1, the council for Tier 2, plus the CEO for Tier 3", () => {
    expect(requiredSeats("G0", 1)).toEqual([]);
    expect(requiredSeats("G0", 2)).toEqual(["ops_excellence", "marcom", "quality"]);
    expect(requiredSeats("G0", 3)).toEqual(["ops_excellence", "marcom", "quality", "ceo"]);
    expect(emptyGates()).toHaveProperty("G0");
  });
  it("spec T36: Gate 3 Tier 1 is Ops Excellence; Gate 4 is the council (plus the CEO for Tier 3), never Finance", () => {
    expect(requiredSeats("G3", 1)).toEqual(["ops_excellence"]);
    for (const tier of [1, 2, 3] as const) expect(requiredSeats("G4", tier)).not.toContain("finance");
    expect(requiredSeats("G4", 1)).toEqual(["ops_excellence", "marcom", "quality"]);
    expect(requiredSeats("G4", 3)).toContain("ceo");
  });
});

describe("Gate 0 checks", () => {
  it("needs the idea and the target customer", () => {
    const l = launch({ stage: "find", spec: { ...launch().spec, description: "A cookie", targetCustomer: "" } });
    expect(gateChecks("G0", l, ctx()).find((c) => c.label === "Target customer named")?.ok).toBe(false);
    l.spec.targetCustomer = "Students";
    expect(gateChecks("G0", l, ctx()).every((c) => c.ok)).toBe(true);
  });
});

describe("Gate 1 checks", () => {
  it("passes a complete record", () => {
    expect(gateChecks("G1", launch(), ctx()).every((c) => c.ok)).toBe(true);
  });
  it("fails without a pilot design or with a Finance block", () => {
    expect(gateChecks("G1", launch({ pilotDesign: undefined }), ctx()).find((c) => c.label === "Pilot design complete")?.ok).toBe(false);
    const blocked = launch();
    blocked.financeCheck = { ...blocked.financeCheck!, result: "block" };
    expect(gateChecks("G1", blocked, ctx()).find((c) => c.label === "Finance agent")?.ok).toBe(false);
  });
  it("spec T11: fails on an Ops capacity block until Ops Excellence overrides", () => {
    const blocked = launch({ capacityCheck: { result: "block", items: [], checkedAt: "", recordVersion: 3 } });
    expect(gateChecks("G1", blocked, ctx()).find((c) => c.label === "Ops capacity agent")?.ok).toBe(false);
    blocked.capacityCheck!.override = { userId: "u-ops", reason: "Pilot stores have spare staff", at: "", recordVersion: 3, signature: "" };
    expect(gateChecks("G1", blocked, ctx()).find((c) => c.label === "Ops capacity agent")?.ok).toBe(true);
  });
  it("only a Launch Owner can submit, and only with checks passing", () => {
    expect(canPropose(owner, launch(), "G1", ctx()).ok).toBe(true);
    expect(canPropose(as("quality"), launch(), "G1", ctx()).ok).toBe(false);
    expect(canPropose(owner, launch({ pilotDesign: undefined }), "G1", ctx()).ok).toBe(false);
  });
});

describe("Gate 2 checks", () => {
  it("flags a pilot that shares stores with a live pilot", () => {
    const other = launch({ id: "L-Y", name: "Other", stage: "pilot", pilotDesign: { ...pilot, testStoreIds: ["S07"], controlStoreIds: ["S08"] } });
    const me = launch({ stage: "prepare", lockedAt: "x" });
    const c = gateChecks("G2", me, ctx([other]));
    expect(c.find((x) => x.label === "No overlapping pilot")?.ok).toBe(false);
  });
  it("flags an area already at its pilot cap", () => {
    const busy = (id: string, s: string) =>
      launch({ id, stage: "pilot", pilotDesign: { ...pilot, testStoreIds: [s], controlStoreIds: [] } });
    const me = launch({ stage: "prepare", lockedAt: "x" });
    const c = gateChecks("G2", me, ctx([busy("A", "S06"), busy("B", "S06")]));
    expect(c.find((x) => x.label === "Pilot capacity per area")?.ok).toBe(false);
  });
});

describe("maker ≠ checker", () => {
  it("the Launch Owner and the proposer can never approve", () => {
    const l = inReview(launch());
    l.gates!.G1.proposedBy = "u-ops_excellence";
    expect(canDecide(as("ops_excellence"), l, "G1").ok).toBe(false);
    expect(canDecide(as("ops_excellence"), l, "G1").why).toMatch(/maker ≠ checker/);
  });
  it("a role without a seat can't decide; a seat decides once per round", () => {
    const l = inReview(launch());
    expect(canDecide(as("finance"), l, "G1").ok).toBe(false);
    expect(canDecide(as("marcom"), l, "G1").ok).toBe(true);
    vote(l.gates!.G1, "marcom", "approve");
    expect(canDecide(as("marcom"), l, "G1").ok).toBe(false);
  });
});

describe("vetoes", () => {
  const seats = requiredSeats("G1", 2);

  it("passes when every seat approves and checks pass", () => {
    const st = inReview(launch()).gates!.G1;
    for (const r of seats) vote(st, r, "approve");
    expect(evaluateGate(st, seats, true)).toBe("passed");
    expect(evaluateGate(st, seats, false)).toBe("in_review");
  });

  it("a Quality veto stops the gate and nobody, including the CEO, can overrule it", () => {
    const st = inReview(launch()).gates!.G1;
    vote(st, "ops_excellence", "approve");
    vote(st, "marcom", "approve");
    vote(st, "quality", "veto");
    expect(evaluateGate(st, seats, true)).toBe("vetoed");
    const q = st.approvals.find((a) => a.role === "quality")!;
    expect(canOverrule(as("ceo"), q).ok).toBe(false);
  });

  it("an Ops veto escalates to the CEO, who can overrule it", () => {
    const st = inReview(launch()).gates!.G1;
    vote(st, "ops_excellence", "veto");
    vote(st, "marcom", "approve");
    vote(st, "quality", "approve");
    expect(evaluateGate(st, seats, true)).toBe("waiting_exception");
    const ops = st.approvals.find((a) => a.role === "ops_excellence")!;
    expect(canOverrule(as("finance"), ops).ok).toBe(false);
    expect(canOverrule(as("ceo"), ops).ok).toBe(true);
    ops.overruledBy = { userId: "u-ceo", reason: "x", at: "" };
    expect(evaluateGate(st, seats, true)).toBe("passed");
  });

  it("approvals from an earlier round don't count", () => {
    const st = inReview(launch()).gates!.G1;
    for (const r of seats) vote(st, r, "approve", { round: 0 });
    expect(evaluateGate(st, seats, true)).toBe("in_review");
  });
});

describe("threshold lock", () => {
  it("before Gate 1 the Launch Owner and Experiment Lead edit; others can't", () => {
    expect(pilotDesignAccess(owner, launch())).toBe("edit");
    expect(pilotDesignAccess(as("experiment_lead"), launch())).toBe("edit");
    expect(pilotDesignAccess(as("finance"), launch())).toBe("none");
  });
  it("after Gate 1 only the CEO, with a reason", () => {
    const locked = launch({ lockedAt: "2026-12-02" });
    expect(pilotDesignAccess(owner, locked)).toBe("none");
    expect(pilotDesignAccess(as("experiment_lead"), locked)).toBe("none");
    expect(pilotDesignAccess(as("ceo"), locked)).toBe("edit_with_reason");
  });
});
