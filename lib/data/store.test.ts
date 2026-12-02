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

  it("Gate 2 goes live once Ops Excellence confirms", () => {
    store.proposeGate("L-002", user("u-khadija"), "G2");
    store.decideGate("L-002", user("u-opex"), "G2", "approve", "");
    expect(store.getLaunch("L-002")!.stage).toBe("pilot");
  });
});
