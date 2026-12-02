import { describe, expect, it } from "vitest";
import seed from "@/seed/launches.json";
import type { Launch, MenuReview } from "@/lib/types";
import { assessOnMenu, daysLive, menuCaseAgainst, menuSlots, nextCheckpoint, proposeMenu, type Criterion } from "@/lib/rules/portfolio";
import { emptyGates, gateChecks, type GateContext } from "@/lib/rules/gates";

const TODAY = "2026-12-02";
const base = (seed.launches as unknown as Launch[]).find((l) => l.id === "L-005")!;

function onMenu(over: Partial<Launch> = {}): Launch {
  return { ...structuredClone(base), stage: "rollout", rolloutStartedAt: "2026-10-30", reviews: [], gates: emptyGates(), ...over };
}

const review = (checkpoint: number, decision: MenuReview["decision"]): MenuReview => ({
  checkpoint,
  daysLive: checkpoint,
  decision,
  agentProposal: decision,
  at: "",
});

const crit = (key: Criterion["key"], status: Criterion["status"]): Criterion => ({ key, label: key, actual: "1", target: "1", status, source: "x" });
const all = (status: Criterion["status"]) =>
  (["sales", "attachment", "repeat", "complaints", "margin", "net_growth"] as const).map((k) => crit(k, status));

describe("review checkpoints", () => {
  it("Day 30, then Day 90; none after KEEP at 90 or KILL; spec T22: a FIX is re-checked 30 days later", () => {
    expect(nextCheckpoint(onMenu())).toBe(30);
    expect(nextCheckpoint(onMenu({ reviews: [review(30, "fix")] }))).toBe(60);
    expect(nextCheckpoint(onMenu({ reviews: [review(30, "fix"), review(60, "fix")] }))).toBe(90);
    expect(nextCheckpoint(onMenu({ reviews: [review(30, "keep")] }))).toBe(90);
    expect(nextCheckpoint(onMenu({ reviews: [review(30, "keep"), review(90, "keep")] }))).toBeUndefined();
    expect(nextCheckpoint(onMenu({ reviews: [review(30, "keep"), review(90, "fix")] }))).toBe(120);
    expect(nextCheckpoint(onMenu({ stage: "retired" }))).toBeUndefined();
  });

  it("counts days since the Scale decision, plus the demo offset", () => {
    expect(daysLive(onMenu(), TODAY)).toBe(33);
    expect(daysLive(onMenu({ liveClockOffsetDays: 10 }), TODAY)).toBe(43);
    expect(daysLive(onMenu({ stage: "pilot" }), TODAY)).toBe(0);
  });
});

describe("Portfolio agent proposal", () => {
  it("a weak sustained product gets KILL, with the case against", () => {
    const weak = onMenu({ sampleProfile: { pilotFactor: 0.9, sustainFactor: 0.45 }, reviews: [review(30, "fix")], rolloutStartedAt: "2026-08-28" });
    const a = assessOnMenu(weak, 60, TODAY);
    expect(a.due).toBe(true);
    expect(a.proposal).toBe("kill");
    expect(a.caseAgainst.length).toBeGreaterThan(0);
    expect(a.criteria.every((c) => c.source.length > 0)).toBe(true);
  });

  it("a strong product gets KEEP", () => {
    const strong = onMenu({ sampleProfile: { pilotFactor: 1.15, sustainFactor: 1.1 } });
    expect(assessOnMenu(strong, 60, TODAY).proposal).toBe("keep");
  });

  it("rules: KILL on weak sales plus no growth; FIX on one fail or two watches", () => {
    expect(proposeMenu(all("pass")).proposal).toBe("keep");
    expect(proposeMenu(all("pass").map((c) => (c.key === "complaints" ? { ...c, status: "fail" as const } : c))).proposal).toBe("fix");
    expect(proposeMenu(all("pass").map((c) => (c.key === "repeat" || c.key === "complaints" ? { ...c, status: "watch" as const } : c))).proposal).toBe("fix");
    expect(proposeMenu(all("pass").map((c) => (c.key === "sales" || c.key === "net_growth" ? { ...c, status: "fail" as const } : c))).proposal).toBe("kill");
  });

  it("the case against is never empty", () => {
    for (const p of ["keep", "fix", "kill"] as const) {
      expect(menuCaseAgainst(p, all("pass"), 10).length).toBeGreaterThan(0);
      expect(menuCaseAgainst(p, all("fail"), 10).length).toBeGreaterThan(0);
    }
  });
});

describe("menu slots: one in, one out", () => {
  it("counts products in rollout or kept, not pilots or retired ones", () => {
    const ls = [onMenu(), onMenu({ stage: "sustain" }), onMenu({ stage: "retired" }), onMenu({ stage: "pilot" })];
    expect(menuSlots(ls, 2)).toEqual({ used: 2, total: 2, full: true });
    expect(menuSlots(ls, 3).full).toBe(false);
  });

  it("blocks a Scale proposal at Gate 3 when the slots are full", () => {
    const l = onMenu({ stage: "pilot" });
    l.gates!.G3 = { ...l.gates!.G3, status: "in_review", proposal: "scale" };
    const ctx = (menuSlots: number): GateContext => ({ others: [onMenu(), onMenu()], stores: [], maxLivePilotsPerArea: 2, today: TODAY, menuSlots });
    const check = (n: number) => gateChecks("G3", l, ctx(n)).find((c) => c.label.startsWith("Menu slot"))!;
    expect(check(2).ok).toBe(false);
    expect(check(3).ok).toBe(true);
  });
});
