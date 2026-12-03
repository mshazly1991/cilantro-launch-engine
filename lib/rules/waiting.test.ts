import { describe, expect, it } from "vitest";
import seed from "@/seed/launches.json";
import type { GuardianFlag, Idea, Launch, Role, SetupChangeList, Store, TeamPack, User } from "@/lib/types";
import { emptyGates, type GateContext } from "@/lib/rules/gates";
import { waitingFor, type WaitingItem, type WaitingWorld } from "@/lib/rules/waiting";

const as = (role: Role, id = `u-${role}`): User => ({ id, name: role, role });
const stores = seed.stores as Store[];
const ctx = (today = "2026-12-02"): GateContext => ({ others: [], stores, maxLivePilotsPerArea: 2, today, menuSlots: 3 });
const owner = as("launch_owner", "u-owner");

function launch(id: string, over: Partial<Launch> = {}): Launch {
  return {
    id,
    ideaId: `I-${id}`,
    name: `Launch ${id}`,
    category: "bakery",
    ownerId: owner.id,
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
    pilotDesign: {
      testStoreIds: ["S05"],
      controlStoreIds: ["S07"],
      startDate: "",
      durationDays: 14,
      thresholds: [{ metric: "attachment_pct", operator: ">=", value: 3 }],
      stopRule: "Complaints above 5 per 1,000 units",
    },
    gates: emptyGates(),
    ...over,
  };
}

const pack = (team: TeamPack["team"], over: Partial<TeamPack> = {}): TeamPack => ({
  team,
  content: "## Pack",
  source: "template",
  preparedBy: "agent:brief",
  status: "draft",
  draftNumber: 1,
  recordVersion: 3,
  generatedAt: "2026-12-01T08:00:00.000Z",
  ...over,
});

/** One of each item type, on separate launches. */
function world(): WaitingWorld {
  // A: Gate 1 in a written council round (Tier 2: Ops, Marcom, Quality).
  const a = launch("L-A");
  a.gates!.G1 = { ...a.gates!.G1, status: "in_review", round: 1, proposedBy: owner.id, proposedAt: "2026-12-01T09:00:00.000Z" };

  // B: Prepare. Marcom's pack waits for Marcom; Training asked for changes; IT's pilot set-up waits for IT.
  const b = launch("L-B", { stage: "prepare", lockedAt: "2026-11-20T00:00:00.000Z" });
  const setup: SetupChangeList = {
    id: "SC-1",
    phase: "pilot",
    effectiveDate: "2026-12-06",
    changes: [{ system: "POS", action: "Add item", storeIds: ["S05"] }],
    approvedStoreIds: ["S05"],
    preparedBy: "agent:setup",
    requestedBy: owner.id,
    recordVersion: 3,
    preparedAt: "2026-12-01T10:00:00.000Z",
    status: "prepared",
  };
  b.packs = {
    marcom: pack("marcom"),
    training: pack("training", { status: "changes_requested", note: "Add the cup size.", decidedBy: "u-training", decidedAt: "2026-12-01T11:00:00.000Z" }),
    it_erp: pack("it_erp", { status: "approved", decidedBy: "u-it_erp" }),
  };
  b.setup = [setup];

  // C: Finance agent block before Spec lock.
  const c = launch("L-C", {
    financeCheck: { result: "block", items: [{ label: "Margin", ok: false, detail: "Below 60%" }], costEgp: 40, marginPct: 30, priceEgp: 60, checkedAt: "2026-12-01T07:00:00.000Z", recordVersion: 3 },
  } as Partial<Launch>);

  // D: Marcom vetoed at Gate 1, so it waits for the CEO as an exception.
  const d = launch("L-D");
  d.gates!.G1 = {
    ...d.gates!.G1,
    status: "waiting_exception",
    round: 1,
    proposedBy: owner.id,
    approvals: [{ id: "A1", round: 1, userId: "u-marcom", role: "marcom", decision: "veto", reason: "Off brand", recordVersion: 3, at: "2026-12-01T12:00:00.000Z" }],
  };

  // E: on the menu with an open stock flag (Supply Chain's).
  const flag: GuardianFlag = {
    id: "GF-1",
    kind: "stock",
    storeId: "S05",
    day: 4,
    evidence: "Stock covers 1.5 days.",
    standard: "At least 2 days of cover",
    source: "Stock – sample data",
    ownerRole: "supply",
    raisedAt: "2026-12-01T06:00:00.000Z",
    status: "open",
  };
  const e = launch("L-E", { stage: "rollout", guardianFlags: [flag] });

  const idea = {
    id: "I-9",
    title: "Date latte",
    kind: "submitted",
    source: "store_staff",
    evidence: "Asked for in stores",
    submittedBy: "u-training",
    submittedAt: "2026-11-25T00:00:00.000Z",
    status: "open",
    scoutCard: { provisionalTier: 2, rank: 1 },
  } as unknown as Idea;

  return { launches: [a, b, c, d, e], ideas: [idea], ctxFor: () => ctx() };
}

const kinds = (items: WaitingItem[]) => items.map((i) => `${i.kind}:${i.launchId ?? i.ideaId}`).sort();

describe("Waiting for you: each role sees exactly its own items", () => {
  const w = world();

  it("Finance block shows for Finance only", () => {
    expect(kinds(waitingFor(as("finance"), w))).toEqual(["finance_block:L-C"]);
    for (const r of ["launch_owner", "ops_excellence", "marcom", "quality", "ceo", "it_erp", "supply", "training"] as Role[]) {
      const u = r === "launch_owner" ? owner : as(r);
      expect(waitingFor(u, w).some((i) => i.kind === "finance_block")).toBe(false);
    }
  });

  it("Marcom: its gate seats, its own pack and the council pick", () => {
    expect(kinds(waitingFor(as("marcom"), w))).toEqual(["council_pick:I-9", "gate_seat:L-A", "pack:L-B"]);
  });

  it("Quality and Ops: their seats (still open in the vetoed round) and the council pick", () => {
    expect(kinds(waitingFor(as("quality"), w))).toEqual(["council_pick:I-9", "gate_seat:L-A", "gate_seat:L-D"]);
    expect(kinds(waitingFor(as("ops_excellence"), w))).toEqual(["council_pick:I-9", "gate_seat:L-A", "gate_seat:L-D"]);
  });

  it("CEO: the vetoed gate as an exception, and the council pick", () => {
    expect(kinds(waitingFor(as("ceo"), w))).toEqual(["ceo_exception:L-D", "council_pick:I-9"]);
  });

  it("IT sees the set-up list; Supply Chain sees its stock flag", () => {
    expect(kinds(waitingFor(as("it_erp"), w))).toEqual(["setup_list:L-B"]);
    expect(kinds(waitingFor(as("supply"), w))).toEqual(["guardian_flag:L-E"]);
  });

  it("Training asked for changes, so the owner has it, not Training", () => {
    expect(kinds(waitingFor(as("training"), w))).toEqual([]);
    const mine = waitingFor(owner, w);
    expect(mine.find((i) => i.kind === "pack_changes")?.detail).toContain("Add the cup size");
    expect(mine.some((i) => i.kind === "gate_seat" || i.kind === "pack" || i.kind === "ceo_exception")).toBe(false);
  });

  it("the owner never sees a seat on their own launch (maker ≠ checker)", () => {
    // Someone who owns L-A and also holds a Quality seat still gets no seat on it.
    const ownerWithSeat = as("quality", owner.id);
    expect(waitingFor(ownerWithSeat, w).some((i) => i.kind === "gate_seat" && i.launchId === "L-A")).toBe(false);
    // Another owner's launch doesn't show in this owner's list.
    expect(waitingFor(as("launch_owner", "u-other"), w)).toEqual([]);
  });

  it("an idea's submitter never gets its pick; the Admin gets nothing", () => {
    const w2 = world();
    w2.ideas[0].submittedBy = "u-marcom";
    expect(waitingFor(as("marcom"), w2).some((i) => i.kind === "council_pick")).toBe(false);
    expect(waitingFor(as("admin"), w)).toEqual([]);
  });

  it("Quality's veto never reaches the CEO: nobody can overrule it", () => {
    const w2 = world();
    const d = w2.launches.find((l) => l.id === "L-D")!;
    d.gates!.G1.approvals[0] = { ...d.gates!.G1.approvals[0], userId: "u-quality", role: "quality" };
    expect(waitingFor(as("ceo"), w2).some((i) => i.kind === "ceo_exception")).toBe(false);
  });

  it("decided items drop off: an approved pack and a closed flag", () => {
    const w2 = world();
    const b = w2.launches.find((l) => l.id === "L-B")!;
    b.packs!.marcom = pack("marcom", { status: "approved", decidedBy: "u-marcom" });
    w2.launches.find((l) => l.id === "L-E")!.guardianFlags![0].status = "resolved";
    expect(waitingFor(as("marcom"), w2).some((i) => i.kind === "pack")).toBe(false);
    expect(waitingFor(as("supply"), w2)).toEqual([]);
  });
});

describe("Waiting for you: links and keys", () => {
  const w = world();
  const all = (["launch_owner", "ops_excellence", "marcom", "quality", "finance", "supply", "it_erp", "ceo"] as Role[]).flatMap((r) =>
    waitingFor(r === "launch_owner" ? owner : as(r), w),
  );

  it("each item opens the right card", () => {
    const href = (kind: WaitingItem["kind"]) => all.find((i) => i.kind === kind)?.href;
    expect(href("gate_seat")).toBe("/launches/L-A#gates");
    expect(href("pack")).toBe("/launches/L-B#team-packs");
    expect(href("pack_changes")).toBe("/launches/L-B#team-packs");
    expect(href("finance_block")).toBe("/launches/L-C#finance");
    expect(href("ceo_exception")).toBe("/launches/L-D#gates");
    expect(href("setup_list")).toBe("/launches/L-B#setup");
    expect(href("guardian_flag")).toBe("/launches/L-E#guardian");
    expect(href("council_pick")).toBe("/ideas#I-9");
  });

  it("keys are stable and unique per person", () => {
    const again = (["marcom", "quality"] as Role[]).flatMap((r) => waitingFor(as(r), world()).map((i) => i.key));
    expect(again).toEqual((["marcom", "quality"] as Role[]).flatMap((r) => waitingFor(as(r), w).map((i) => i.key)));
    for (const r of ["marcom", "quality", "ceo"] as Role[]) {
      const keys = waitingFor(as(r), w).map((i) => i.key);
      expect(new Set(keys).size).toBe(keys.length);
    }
    expect(waitingFor(as("quality"), w).find((i) => i.launchId === "L-A")?.key).toBe("gate_seat:L-A:G1:round-1:quality");
  });

  it("oldest first", () => {
    const since = waitingFor(as("marcom"), w).map((i) => i.since);
    expect(since).toEqual([...since].sort());
  });
});
