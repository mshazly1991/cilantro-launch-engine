/**
 * Data-layer integrity: the rules hold even if someone bypasses the UI.
 * Runs against a throwaway data folder, never the real data/db.json.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { User } from "@/lib/types";

let store: typeof import("@/lib/data/store");
const original = process.cwd();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "launch-engine-"));

const user = (id: string) => store.getUser(id) as User;

beforeAll(async () => {
  delete process.env.ANTHROPIC_API_KEY; // tests never call the real API
  process.chdir(tmp);
  store = await import("@/lib/data/store");
});

afterAll(() => {
  process.chdir(original);
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("locked records", () => {
  it("refuses spec edits after Spec lock", () => {
    expect(store.getLaunch("L-001")?.lockedAt).toBeTruthy();
    expect(() => store.mutateLaunch("L-001", user("u-shorouk"), "Edit", () => "x")).toThrow(/locked/);
  });

  it("refuses pilot-target changes after lock, except the CEO with a reason", () => {
    const change = () => store.updatePilotDesign("L-001", user("u-shorouk"), "Change", (pd) => ((pd.thresholds[0].value = 1), "x"));
    expect(change).toThrow(/locked/);
    expect(() => store.updatePilotDesign("L-001", user("u-exp"), "Change", () => "x")).toThrow(/locked/);
    expect(() => store.updatePilotDesign("L-001", user("u-ceo"), "Change", () => "x")).toThrow(/reason/);
    const v = store.getLaunch("L-001")!.version;
    store.updatePilotDesign("L-001", user("u-ceo"), "Change", (pd) => ((pd.thresholds[0].value = 4), "attachment 3 → 4"), "Board asked for a tougher bar");
    expect(store.getLaunch("L-001")!.version).toBe(v + 1);
    const last = store.listAudit("L-001")[0];
    expect(last.action).toMatch(/CEO override/);
    expect(last.reason).toBe("Board asked for a tougher bar");
  });
});

describe("Gate 1 for Kretze Pretzels (Tier 2)", () => {
  it("refuses decisions from the owner and from non-seats", () => {
    store.proposeGate("L-002", user("u-khadija"), "G1");
    expect(() => store.decideGate("L-002", user("u-khadija"), "G1", "approve", "")).toThrow();
    expect(() => store.decideGate("L-002", user("u-finance"), "G1", "approve", "")).toThrow(/don't sit at this gate/);
  });

  it("a Quality veto stops it and the CEO can't overrule it", () => {
    store.decideGate("L-002", user("u-opex"), "G1", "approve", "");
    store.decideGate("L-002", user("u-marcom"), "G1", "approve", "");
    expect(() => store.decideGate("L-002", user("u-quality"), "G1", "veto", "short")).toThrow(/reason/);
    store.decideGate("L-002", user("u-quality"), "G1", "veto", "Supplier not yet audited on site");
    const st = store.getLaunch("L-002")!.gates!.G1;
    expect(st.status).toBe("vetoed");
    const veto = st.approvals.find((a) => a.role === "quality")!;
    expect(() => store.overruleVeto("L-002", user("u-ceo"), "G1", veto.id, "We need this launch now")).toThrow(/absolute/);
  });

  it("a record change restarts the review; a clean round passes and locks the spec", () => {
    store.mutateLaunch("L-002", user("u-khadija"), "Edit", (l) => ((l.spec.description = "Audited"), "x"));
    expect(store.getLaunch("L-002")!.gates!.G1.status).toBe("not_started");
    store.proposeGate("L-002", user("u-khadija"), "G1");
    for (const id of ["u-opex", "u-marcom", "u-quality"]) store.decideGate("L-002", user(id), "G1", "approve", "");
    const l = store.getLaunch("L-002")!;
    expect(l.gates!.G1.status).toBe("passed");
    expect(l.lockedAt).toBeTruthy();
    expect(l.stage).toBe("prepare");
  });

  it("Gate 2 can't be submitted until every team approves its pack", async () => {
    expect(() => store.proposeGate("L-002", user("u-khadija"), "G2")).toThrow(/Team packs approved/);
    // Only the Launch Owner asks the agent; the drafts come from the agent, not a person.
    await expect(store.generatePacks("L-002", user("u-quality"))).rejects.toThrow(/Launch Owner/);
    const teams = await store.generatePacks("L-002", user("u-khadija"));
    expect(teams).toHaveLength(5);
    const packs = store.getLaunch("L-002")!.packs!;
    expect(packs.marcom!.preparedBy).toBe("agent:brief");
    expect(packs.marcom!.source).toBe("template");
    expect(store.listAudit("L-002")[0].actor).toBe("agent:brief");
  });

  it("only the team approves its own pack; the owner never does", async () => {
    expect(() => store.decidePack("L-002", user("u-khadija"), "marcom", "approve", "")).toThrow(/Only Marcom/);
    expect(() => store.decidePack("L-002", user("u-quality"), "marcom", "approve", "")).toThrow(/Only Marcom/);
    expect(() => store.decidePack("L-002", user("u-marcom"), "marcom", "changes", "short")).toThrow(/10 characters/);
    store.decidePack("L-002", user("u-marcom"), "marcom", "changes", "Shorter Arabic line please");
    expect(() => store.decidePack("L-002", user("u-marcom"), "marcom", "approve", "")).toThrow(/isn't waiting/);
    await store.redraftPack("L-002", user("u-marcom"), "marcom");
    const p = store.getLaunch("L-002")!.packs!.marcom!;
    expect(p.status).toBe("draft");
    expect(p.draftNumber).toBe(2);
    expect(store.listAudit("L-002")[0].reason).toBe("Shorter Arabic line please");
  });

  it("spec T14: the team edits its own draft, and the edit is logged", () => {
    expect(() => store.editPack("L-002", user("u-khadija"), "training", "Owner rewrites the training pack text")).toThrow();
    store.editPack("L-002", user("u-training"), "training", "Ten-minute huddle, then a timed practice build for every barista.");
    const p = store.getLaunch("L-002")!.packs!.training!;
    expect(p.editedBy).toBe("u-training");
    expect(store.listAudit("L-002")[0].action).toMatch(/Edited/);
  });

  it("spec T30: Gate 2 waits for IT to publish; then Ops Excellence takes it live", () => {
    const approvers = { marcom: "u-marcom", training: "u-training", it_erp: "u-it", quality: "u-quality", supply: "u-supply" } as const;
    for (const [team, id] of Object.entries(approvers)) store.decidePack("L-002", user(id), team as keyof typeof approvers, "approve", "");
    expect(() => store.proposeGate("L-002", user("u-khadija"), "G2")).toThrow(/Published/);
    expect(() => store.publishProduct("L-002", user("u-khadija"))).toThrow(/Only IT/);
    store.publishProduct("L-002", user("u-it"));
    store.proposeGate("L-002", user("u-khadija"), "G2");
    store.decideGate("L-002", user("u-opex"), "G2", "approve", "");
    expect(store.getLaunch("L-002")!.stage).toBe("pilot");
  });
});

describe("Gate 3: readout, memo and the council's decision", () => {
  it("can't be submitted before day 7 or without the memo", async () => {
    expect(store.getReadout("L-002").daysRun).toBe(0);
    await expect(store.generateMemo("L-002", user("u-khadija"))).rejects.toThrow(/day 7/);
    expect(() => store.advancePilotClock("L-002", user("u-khadija"), 14)).toThrow(/Experiment Lead/);
    store.advancePilotClock("L-002", user("u-exp"), 14);
    expect(store.getReadout("L-002").daysRun).toBe(14);
    expect(() => store.proposeGate("L-002", user("u-khadija"), "G3", "stop", "Attachment far below bar")).toThrow(/Decision memo/);
  });

  it("the memo is the agent's, carries the case against, and Stop moves the launch to stopped", async () => {
    await expect(store.generateMemo("L-002", user("u-marcom"))).rejects.toThrow(/Launch Owner or the Experiment Lead/);
    await store.generateMemo("L-002", user("u-khadija"));
    const memo = store.getLaunch("L-002")!.memo!;
    expect(memo.preparedBy).toBe("agent:readout");
    expect(memo.content).toContain("## The Case Against");
    expect(store.listAudit("L-002")[0].actor).toBe("agent:readout");
    // The owner may propose against the agent's recommendation; the council decides.
    store.proposeGate("L-002", user("u-khadija"), "G3", "stop", "Attachment far below the locked bar");
    expect(() => store.decideGate("L-002", user("u-khadija"), "G3", "approve", "")).toThrow();
    for (const id of ["u-opex", "u-marcom", "u-quality"]) store.decideGate("L-002", user(id), "G3", "approve", "");
    const l = store.getLaunch("L-002")!;
    expect(l.stage).toBe("stopped");
    // Spec T34: close-out tasks for IT (1 day) and Supply Chain (3 days); each marks only its own.
    expect(l.closeOut!.map((t) => t.role)).toEqual(["it_erp", "supply"]);
    expect(() => store.completeCloseOut("L-002", user("u-supply"), "deactivate")).toThrow();
    store.completeCloseOut("L-002", user("u-it"), "deactivate");
    expect(store.getLaunch("L-002")!.closeOut![0].doneBy).toBe("u-it");
  });

  it("spec T19: the readout's recommendation is computed by code from five conditions", () => {
    const r = store.getReadout("L-001");
    expect(r.conditions).toHaveLength(5);
    const all = r.conditions.every((c) => c.ok);
    if (!r.stop.triggered) expect(r.recommendation).toBe(all ? "scale" : "iterate");
  });

  it("Spice White Mocha (Tier 1) scales once Ops Excellence approves", async () => {
    expect(store.getReadout("L-001").complete).toBe(true);
    await store.generateMemo("L-001", user("u-shorouk"));
    store.proposeGate("L-001", user("u-shorouk"), "G3", "scale", "All locked thresholds met");
    expect(() => store.decideGate("L-001", user("u-quality"), "G3", "approve", "")).toThrow(/don't sit at this gate/);
    store.decideGate("L-001", user("u-opex"), "G3", "approve", "");
    expect(store.getLaunch("L-001")!.stage).toBe("rollout");
    expect(store.getLaunch("L-001")!.rolloutStartedAt).toBeTruthy();
  });
});

describe("Gate 4: keep, fix or kill", () => {
  it("the menu is full after the Scale: one in, one out", () => {
    expect(store.getMenuSlots()).toEqual({ used: 3, total: 3, full: true });
  });

  it("a weak product shows a KILL proposal from the Portfolio agent", () => {
    const a = store.getMenuAssessment("L-006");
    expect(a.due).toBe(true);
    expect(a.checkpoint).toBe(90);
    expect(a.proposal).toBe("kill");
    expect(a.caseAgainst.length).toBeGreaterThan(0);
  });

  it("only Gate 4 proposals are accepted, and the owner never decides", () => {
    expect(() => store.proposeGate("L-006", user("u-khadija"), "G4", "scale", "Sales are fine really")).toThrow();
    store.proposeGate("L-006", user("u-khadija"), "G4", "kill", "Sales and repeat far below target");
    expect(() => store.decideGate("L-006", user("u-khadija"), "G4", "approve", "")).toThrow();
    expect(() => store.decideGate("L-006", user("u-finance"), "G4", "approve", "")).toThrow(/don't sit at this gate/);
  });

  it("spec T36: the council takes it off the menu, which frees a slot and creates close-out tasks", () => {
    for (const id of ["u-opex", "u-marcom", "u-quality"]) store.decideGate("L-006", user(id), "G4", "approve", "");
    const l = store.getLaunch("L-006")!;
    expect(l.stage).toBe("retired");
    expect(l.closeOut).toHaveLength(2);
    expect(l.reviews!.at(-1)).toMatchObject({ checkpoint: 90, decision: "kill", agentProposal: "kill" });
    expect(store.getMenuSlots().full).toBe(false);
    expect(store.listAudit("L-006").some((e) => /Day-90 decision: KILL/i.test(e.action))).toBe(true);
  });

  it("a Day-30 KEEP reopens Gate 4 for the Day-90 review", () => {
    expect(store.getMenuAssessment("L-005").checkpoint).toBe(30);
    store.proposeGate("L-005", user("u-shorouk"), "G4", "keep", "Selling at forecast, people come back");
    for (const id of ["u-opex", "u-marcom", "u-quality"]) store.decideGate("L-005", user(id), "G4", "approve", "");
    const l = store.getLaunch("L-005")!;
    expect(l.stage).toBe("sustain");
    expect(l.gates!.G4.status).toBe("not_started");
    expect(store.getMenuAssessment("L-005")).toMatchObject({ checkpoint: 90, due: false });
    expect(() => store.proposeGate("L-005", user("u-shorouk"), "G4", "keep", "Still selling at forecast")).toThrow(/Review is due/);
  });

  it("only the Experiment Lead or the CEO moves the on-menu clock, and it is logged", () => {
    expect(() => store.advanceLiveClock("L-005", user("u-shorouk"), 30)).toThrow(/Experiment Lead/);
    const before = store.getMenuAssessment("L-005").daysLive;
    store.advanceLiveClock("L-005", user("u-exp"), 60);
    expect(store.getMenuAssessment("L-005").daysLive).toBe(before + 60);
    expect(store.getMenuAssessment("L-005").due).toBe(true);
    expect(store.listAudit("L-005")[0].action).toMatch(/on-menu clock/);
  });
});

describe("spec alignment (Must tests)", () => {
  beforeAll(() => store.resetToSample(user("u-ceo")));

  it("T35: Iterate goes back to Design as a new version, and the pilot targets stay locked", async () => {
    store.advancePilotClock("L-001", user("u-exp"), 14);
    await store.generateMemo("L-001", user("u-shorouk"));
    const v = store.getLaunch("L-001")!.version;
    store.proposeGate("L-001", user("u-shorouk"), "G3", "iterate", "Attachment short of the bar; try a smaller cup");
    store.decideGate("L-001", user("u-opex"), "G3", "approve", "");
    const l = store.getLaunch("L-001")!;
    expect(l.stage).toBe("design");
    expect(l.version).toBe(v + 1);
    expect(l.lockedAt).toBeFalsy(); // the recipe can change…
    expect(l.thresholdsLockedAt).toBeTruthy(); // …the targets can't
    store.mutateLaunch("L-001", user("u-shorouk"), "Edit", (x) => ((x.spec.description = "Smaller cup"), "x"));
    expect(() => store.updatePilotDesign("L-001", user("u-shorouk"), "Change", (pd) => ((pd.thresholds[0].value = 1), "x"))).toThrow(/locked/);
    store.updatePilotDesign("L-001", user("u-ceo"), "Change", (pd) => ((pd.thresholds[0].value = 2.5), "x"), "Smaller cup sells to fewer guests");
    expect(store.listAudit("L-001")[0].action).toMatch(/CEO override/);
  });

  it("T11: the capacity agent blocks the slow Premium Latte; only Ops Excellence overrides", () => {
    expect(store.getLaunch("L-007")!.capacityCheck!.result).toBe("block");
    expect(() => store.overrideCapacity("L-007", user("u-shorouk"), "We will add a barista")).toThrow();
    expect(() => store.overrideCapacity("L-007", user("u-finance"), "We will add a barista")).toThrow();
    store.overrideCapacity("L-007", user("u-opex"), "Pilot stores have a second barista at peak");
    expect(store.getLaunch("L-007")!.capacityCheck!.override?.userId).toBe("u-opex");
    // A change to prep time makes the override lapse.
    store.mutateLaunch("L-007", user("u-shorouk"), "Prep", (x) => ((x.spec.prepSeconds = 110), "x"));
    expect(store.getLaunch("L-007")!.capacityCheck!.override).toBeFalsy();
  });

  it("T1: a new launch starts in Find and bet; a Tier 1 owner commits it to Design alone", () => {
    const l = store.createLaunch(user("u-shorouk"), {
      name: "Hazelnut Latte",
      category: "hot_beverage",
      description: "Hazelnut syrup in our latte",
      proposedPriceEgp: 120,
      targetCustomer: "Regulars who like sweet coffee",
    });
    expect(l.stage).toBe("find");
    expect(l.tier).toBe(1);
    store.proposeGate(l.id, user("u-shorouk"), "G0");
    expect(store.getLaunch(l.id)!.stage).toBe("design");
    expect(store.getLaunch(l.id)!.gates!.G0.status).toBe("passed");
  });

  it("T1: a Tier 3 bet needs the council and the CEO", () => {
    store.proposeGate("L-004", user("u-khadija"), "G0");
    expect(store.getLaunch("L-004")!.stage).toBe("find");
    for (const id of ["u-opex", "u-marcom", "u-quality"]) store.decideGate("L-004", user(id), "G0", "approve", "");
    expect(store.getLaunch("L-004")!.stage).toBe("find");
    store.decideGate("L-004", user("u-ceo"), "G0", "approve", "");
    expect(store.getLaunch("L-004")!.stage).toBe("design");
  });

  it("T28: the Admin assigns roles but never edits launch data", () => {
    const admin = user("u-admin");
    expect(admin.role).toBe("admin");
    expect(() => store.mutateLaunch("L-007", admin, "Edit", () => "x")).toThrow();
    expect(() => store.setUserRole(user("u-ceo"), "u-marcom", "training")).toThrow(/Admin/);
    expect(() => store.setUserRole(admin, "u-admin", "ceo")).toThrow(/own role/);
    store.setUserRole(admin, "u-marcom", "training");
    expect(user("u-marcom").role).toBe("training");
    store.setUserRole(admin, "u-marcom", "marcom");
  });

  it("T26: every audit entry carries the actor's role", () => {
    const log = store.listAudit();
    expect(log.find((e) => e.action === "Changed a role")?.role).toBe("admin");
    expect(log.find((e) => e.actor.startsWith("agent:"))?.role).toBe("agent");
  });
});
