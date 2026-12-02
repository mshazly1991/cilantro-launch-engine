import { beforeAll, describe, expect, it } from "vitest";
import type { Launch } from "@/lib/types";
import {
  buildReadout,
  CASE_AGAINST_HEADING,
  canAdvanceClock,
  canRequestMemo,
  judgeThresholds,
  parseStopRule,
  pilotDaysRun,
  recommend,
  scaleConditions,
  simulatePilot,
  stopRuleStatus,
  type DayPoint,
} from "@/lib/rules/pilot";
import { caseAgainst, draftMemo, templateMemo } from "@/lib/agents/readout";

function launch(over: Partial<Launch> = {}): Launch {
  return {
    id: "L-T",
    ideaId: "I-T",
    name: "Test Mocha",
    category: "hot_beverage",
    ownerId: "u-owner",
    stage: "pilot",
    lockedAt: "2026-11-10T00:00:00Z",
    version: 3,
    tier: 1,
    tierReasons: [],
    createdAt: "",
    updatedAt: "",
    spec: {
      description: "",
      ingredients: [{ name: "Milk", isNew: false, supplier: "Dairy", supplierIsNew: false, qty: 0.25, unit: "l", unitCostEgp: 30 }],
      equipment: [],
      newCategory: false,
      newPartner: false,
      capexEgp: 0,
      proposedPriceEgp: 120,
      standards: [],
      shelfLifeHours: 0,
      forecastUnitsPerStorePerDay: 25,
    },
    pilotDesign: {
      testStoreIds: ["S01", "S03"],
      controlStoreIds: ["S02", "S04"],
      startDate: "2026-11-15",
      durationDays: 14,
      thresholds: [
        { metric: "attachment_pct", operator: ">=", value: 3 },
        { metric: "uplift_vs_control_pct", operator: ">=", value: 2 },
      ],
      stopRule: "Complaints above 5 per 1,000 units for 3 days in a row",
    },
    ...over,
  };
}

const stores = [
  { id: "S01", name: "A", area: 1 },
  { id: "S02", name: "B", area: 1 },
  { id: "S03", name: "C", area: 2 },
  { id: "S04", name: "D", area: 2 },
];

beforeAll(() => {
  delete process.env.ANTHROPIC_API_KEY;
});

describe("pilot clock and simulated data", () => {
  it("counts days from the start date, capped at the duration, plus the demo offset", () => {
    expect(pilotDaysRun(launch(), "2026-11-20")).toBe(5);
    expect(pilotDaysRun(launch(), "2027-01-01")).toBe(14);
    expect(pilotDaysRun(launch({ pilotClockOffsetDays: 4 }), "2026-11-20")).toBe(9);
    expect(pilotDaysRun(launch({ stage: "prepare" }), "2026-11-20")).toBe(0);
  });

  it("is deterministic and control stores never sell the new item", () => {
    const a = simulatePilot(launch(), 14);
    expect(simulatePilot(launch(), 14)).toEqual(a);
    expect(a).toHaveLength(14 * 4);
    expect(a.filter((r) => r.isControl).every((r) => r.units === 0)).toBe(true);
  });
});

describe("judging against locked thresholds", () => {
  it("marks met and missed with the gap", () => {
    const r = judgeThresholds(
      [
        { metric: "attachment_pct", operator: ">=", value: 4 },
        { metric: "complaints_per_1000", operator: "<=", value: 3 },
      ],
      { attachment_pct: 3, complaints_per_1000: 2, units_per_store_day: 0, uplift_vs_control_pct: 0 },
    );
    expect(r[0]).toMatchObject({ ok: false, gapPct: -25 });
    expect(r[1].ok).toBe(true);
  });

  it("reads the stop rule written at Gate 1 and fires after N days in a row", () => {
    expect(parseStopRule("Complaints above 5 per 1,000 units for 3 days in a row")).toEqual({
      metric: "complaints_per_1000",
      direction: "above",
      value: 5,
      days: 3,
    });
    expect(parseStopRule("Below 10 units per store per day for 4 days in a row")?.metric).toBe("units_per_store_day");
    const pt = (day: number, c: number): DayPoint => ({ day, unitsPerStore: 20, testIndex: 100, controlIndex: 100, complaintsPer1000: c });
    const s = stopRuleStatus("Complaints above 5 per 1,000 units for 3 days in a row", [pt(1, 6), pt(2, 7), pt(3, 2), pt(4, 6), pt(5, 6), pt(6, 9)]);
    expect(s).toMatchObject({ triggered: true, triggeredOnDay: 6, longestRun: 3 });
    expect(stopRuleStatus("Use judgement", []).understood).toBe(false);
  });

  it("spec T19: SCALE only when all five conditions hold, computed by code; STOP when the stop rule fires; else ITERATE", () => {
    const good = { units_per_store_day: 24, attachment_pct: 5, uplift_vs_control_pct: 3, complaints_per_1000: 2 };
    const facts = (m: Partial<typeof good> = {}, margin = 70) => ({
      metrics: { ...good, ...m },
      thresholds: [{ metric: "units_per_store_day" as const, operator: ">=" as const, value: 25 }],
      forecastUnits: 25,
      marginPct: margin,
      minMarginPct: 65,
    });
    const quiet = { understood: true, triggered: false, longestRun: 0 };
    // 24 units is 96% of the 25 target, so it counts.
    expect(scaleConditions(facts()).every((c) => c.ok)).toBe(true);
    expect(recommend(scaleConditions(facts()), quiet).recommendation).toBe("scale");
    expect(recommend(scaleConditions(facts({ units_per_store_day: 23 })), quiet).recommendation).toBe("iterate");
    expect(recommend(scaleConditions(facts({ uplift_vs_control_pct: -1 })), quiet).recommendation).toBe("iterate");
    expect(recommend(scaleConditions(facts({ complaints_per_1000: 4 })), quiet).recommendation).toBe("iterate");
    expect(recommend(scaleConditions(facts({}, 60)), quiet).recommendation).toBe("iterate");
    expect(recommend(scaleConditions(facts()), { ...quiet, triggered: true, triggeredOnDay: 4 }).recommendation).toBe("stop");
  });

  it("spec T16: the readout carries a status: on track, at risk or stop rule hit", () => {
    const r = buildReadout(launch(), "2026-11-20", 65);
    expect(["on_track", "at_risk", "stop_rule_hit"]).toContain(r.status);
    expect(r.conditions).toHaveLength(5);
  });
});

describe("Gate 3 memo", () => {
  it("always carries the case against, whatever it recommends", async () => {
    const readout = buildReadout(launch(), "2026-12-02");
    expect(readout.complete).toBe(true);
    const memo = await draftMemo(launch(), readout, stores);
    expect(memo.source).toBe("template");
    expect(memo.content).toContain(CASE_AGAINST_HEADING);
    expect(memo.content).toContain(`Recommendation: ${readout.recommendation.toUpperCase()}`);
    expect(memo.content).toContain("POS – simulated sample data");
    // Spec T18: recommendation, numbers vs thresholds, case against, risks, and the plan.
    expect(memo.content).toContain("## Risks");
    expect(memo.content).toContain("## Scale Conditions (Computed by Code)");
    for (const recommendation of ["scale", "iterate", "stop"] as const) {
      const r = { ...readout, recommendation };
      expect(caseAgainst(launch(), r).length).toBeGreaterThan(0);
      expect(templateMemo(launch(), r, stores)).toContain(CASE_AGAINST_HEADING);
    }
  });

  it("only the owner or Experiment Lead asks for it, from day 7; only they or the CEO move the demo clock", () => {
    const owner = { id: "u-owner", name: "O", role: "launch_owner" as const };
    expect(canRequestMemo(owner, launch(), 6).ok).toBe(false);
    expect(canRequestMemo(owner, launch(), 7).ok).toBe(true);
    expect(canRequestMemo({ ...owner, role: "marcom" }, launch(), 14).ok).toBe(false);
    expect(canAdvanceClock(owner, launch()).ok).toBe(false);
    expect(canAdvanceClock({ ...owner, role: "experiment_lead" }, launch()).ok).toBe(true);
    expect(canAdvanceClock({ ...owner, role: "ceo" }, launch()).ok).toBe(false);
  });
});
