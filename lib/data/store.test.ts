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

  it("Gate 2 goes live once all packs are approved and Ops Excellence confirms", () => {
    const approvers = { marcom: "u-marcom", training: "u-training", it_erp: "u-it", quality: "u-quality", supply: "u-supply" } as const;
    for (const [team, id] of Object.entries(approvers)) store.decidePack("L-002", user(id), team as keyof typeof approvers, "approve", "");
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
    expect(store.getLaunch("L-002")!.stage).toBe("stopped");
  });

  it("Spice White Mocha (Tier 1) scales once Ops Excellence and Quality approve", async () => {
    expect(store.getReadout("L-001").complete).toBe(true);
    await store.generateMemo("L-001", user("u-shorouk"));
    store.proposeGate("L-001", user("u-shorouk"), "G3", "scale", "All locked thresholds met");
    store.decideGate("L-001", user("u-opex"), "G3", "approve", "");
    store.decideGate("L-001", user("u-quality"), "G3", "approve", "");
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
    expect(() => store.decideGate("L-006", user("u-marcom"), "G4", "approve", "")).toThrow(/don't sit at this gate/);
  });

  it("Ops Excellence, Finance and the CEO take it off the menu, which frees a slot", () => {
    for (const id of ["u-opex", "u-finance", "u-ceo"]) store.decideGate("L-006", user(id), "G4", "approve", "");
    const l = store.getLaunch("L-006")!;
    expect(l.stage).toBe("retired");
    expect(l.reviews!.at(-1)).toMatchObject({ checkpoint: 90, decision: "kill", agentProposal: "kill" });
    expect(store.getMenuSlots().full).toBe(false);
    expect(store.listAudit("L-006").some((e) => /Day-90 decision: KILL/i.test(e.action))).toBe(true);
  });

  it("a Day-30 KEEP reopens Gate 4 for the Day-90 review", () => {
    expect(store.getMenuAssessment("L-005").checkpoint).toBe(30);
    store.proposeGate("L-005", user("u-shorouk"), "G4", "keep", "Selling at forecast, people come back");
    for (const id of ["u-opex", "u-finance", "u-ceo"]) store.decideGate("L-005", user(id), "G4", "approve", "");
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
