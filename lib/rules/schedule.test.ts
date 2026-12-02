import { describe, expect, it } from "vitest";
import type { AuditEvent, GateState, Launch, Role, SpotCheck, Store } from "@/lib/types";
import {
  addWorkingDays,
  deadlockDue,
  earliestPilotStart,
  isWorkingDay,
  noticeOk,
  reminderDue,
  writtenWindowDue,
  writtenWindowEnds,
} from "@/lib/rules/schedule";
import { suggestControlStores } from "@/lib/rules/controls";
import { canEditRule, ruleValue } from "@/lib/rules/rulebook";
import { agentLevel, canConfirmAgent, canSpotCheck, confirmationBasis, isConfirmed, monthlySample } from "@/lib/rules/spotcheck";
import { evaluateGate, gateChecks, type GateContext } from "@/lib/rules/gates";
import { budgetUsedEgp, launchCostEgp, pilotStockEgp, quarterOf } from "@/lib/rules/budget";
import { cairoDate } from "@/lib/rules/dates";

const as = (role: Role) => ({ id: `u-${role}`, name: role, role });

describe("store notice (5 working days after Gate 1)", () => {
  it("skips Friday and Saturday", () => {
    expect(isWorkingDay("2026-12-04")).toBe(false); // Friday
    expect(isWorkingDay("2026-12-06")).toBe(true); // Sunday
    expect(addWorkingDays("2026-12-02", 5)).toBe("2026-12-09"); // Wed → next Wed
  });
  it("blocks an early start unless the launch is Urgent", () => {
    const l = { lockedAt: "2026-12-02T09:00:00Z" } as Launch;
    expect(earliestPilotStart(l)).toBe("2026-12-09");
    expect(noticeOk(l, "2026-12-08")).toBe(false);
    expect(noticeOk(l, "2026-12-09")).toBe(true);
    expect(noticeOk({ ...l, urgent: { userId: "u", reason: "Ramadan window", at: "" } }, "2026-12-03")).toBe(true);
  });
});

describe("pilot reminders (T38)", () => {
  const pilot = (over: Partial<Launch> = {}) => ({ stage: "pilot", pilotDesign: { durationDays: 14 }, ...over }) as Launch;
  it("fires at 3, 2 and 1 days left, once each", () => {
    expect(reminderDue(pilot(), 10)).toBeUndefined();
    expect(reminderDue(pilot(), 11)).toBe(3);
    expect(reminderDue(pilot({ pilotReminders: [{ daysLeft: 3, at: "" }] }), 11)).toBeUndefined();
    expect(reminderDue(pilot(), 13)).toBe(1);
    expect(reminderDue(pilot(), 14)).toBeUndefined();
    expect(reminderDue(pilot({ stage: "prepare" }), 11)).toBeUndefined();
  });
});

describe("council meeting and deadlock (T32, T33)", () => {
  const meetingAt = "2026-12-01T09:00:00Z";
  const st = (): GateState => ({
    gate: "G1",
    status: "in_review",
    round: 1,
    approvals: [],
    meeting: { round: 1, userId: "u-marcom", role: "marcom", reason: "Brand fit unclear", at: meetingAt },
  });
  it("escalates 48 hours after the objection, not before", () => {
    expect(deadlockDue(st(), "2026-12-03T08:59:00Z")).toBe(false);
    expect(deadlockDue(st(), "2026-12-03T09:00:00Z")).toBe(true);
    expect(deadlockDue({ ...st(), round: 2 }, "2026-12-09T00:00:00Z")).toBe(false);
  });
  it("an escalated gate waits for the CEO; the CEO's approval clears every seat but Quality's", () => {
    const seats: Role[] = ["ops_excellence", "marcom", "quality"];
    const escalated = { ...st(), escalatedAt: "2026-12-03T09:00:00Z", status: "waiting_exception" as const };
    expect(evaluateGate(escalated, seats, true)).toBe("waiting_exception");
    const ceo = { ...escalated, ceoResolution: { round: 1, userId: "u-ceo", decision: "approve" as const, reason: "Go", at: "" } };
    expect(evaluateGate(ceo, seats, true)).toBe("in_review"); // Quality hasn't approved
    ceo.approvals.push({ id: "a", round: 1, userId: "u-quality", role: "quality", decision: "approve", reason: "", recordVersion: 1, at: "" });
    expect(evaluateGate(ceo, seats, true)).toBe("passed");
  });
});

describe("control store suggestions (Pilot Analyst, level 1)", () => {
  const stores: Store[] = [1, 1, 2, 2, 3, 3, 4, 4].map((area, i) => ({ id: `S0${i + 1}`, name: `S${i + 1}`, area }));
  it("matches each test store in its own area, else the nearest, skipping stores in a live pilot", () => {
    expect(suggestControlStores(["S01", "S03"], stores, [])).toEqual(["S02", "S04"]);
    const live = { stage: "pilot", pilotDesign: { testStoreIds: ["S01", "S02"], controlStoreIds: ["S03", "S04"] } } as Launch;
    expect(suggestControlStores(["S05", "S06"], stores, [live])).toEqual(["S07", "S08"]);
  });
});

describe("Rules page", () => {
  it("only the owning team edits its rule", () => {
    expect(canEditRule(as("ops_excellence"), "maxPrepSeconds").ok).toBe(true);
    expect(canEditRule(as("ceo"), "maxPrepSeconds").ok).toBe(false);
    expect(canEditRule(as("quality"), "complaintsBaselinePer1000").ok).toBe(true);
    expect(canEditRule(as("it_erp"), "noticeWorkingDays").ok).toBe(true);
    expect(canEditRule(as("launch_owner"), "noticeWorkingDays").ok).toBe(false);
    expect(ruleValue({ launchBudgetEgp: 0, menuSlots: 3, maxLivePilotsPerArea: 2 }, "noticeWorkingDays")).toBe(5);
  });
});

describe("monthly spot-check", () => {
  const ev = (i: number, actor = "agent:finance"): AuditEvent => ({ id: `ev-${i}`, at: "2026-12-01T00:00:00Z", actor, action: "x", details: "" });
  it("samples about 10% of the month's agent outputs, the same every time", () => {
    const audit = [...Array.from({ length: 200 }, (_, i) => ev(i)), ev(999, "user:u-ceo")];
    const a = monthlySample(audit, "2026-12");
    expect(a.length).toBeGreaterThan(5);
    expect(a.length).toBeLessThan(45);
    expect(a.every((e) => e.actor.startsWith("agent:"))).toBe(true);
    expect(monthlySample([...audit, ev(500)], "2026-12").filter((e) => e.id !== "ev-500")).toEqual(a);
    expect(monthlySample([ev(1)], "2026-12")).toHaveLength(1);
  });
  it("only Finance and Quality check; each error lowers the agent's level, never below 1", () => {
    expect(canSpotCheck(as("finance")).ok).toBe(true);
    expect(canSpotCheck(as("quality")).ok).toBe(true);
    expect(canSpotCheck(as("ceo")).ok).toBe(false);
    const err = (agent: string): SpotCheck => ({ id: "x", month: "", eventId: "", agent, verdict: "error", note: "", userId: "", at: "" });
    expect(agentLevel("finance", [])).toBe(3);
    expect(agentLevel("finance", [err("finance")])).toBe(2);
    expect(agentLevel("brief", [err("brief")])).toBe(1);
  });
});

describe("Tier 2 written window (24 hours)", () => {
  const st = (over: Partial<GateState> = {}): GateState => ({
    gate: "G1",
    status: "in_review",
    round: 1,
    approvals: [],
    proposedAt: "2026-12-01T09:00:00Z",
    ...over,
  });
  it("turns into a meeting only for Tier 2 council rounds with seats still open after 24 hours", () => {
    expect(writtenWindowEnds(st())).toBe("2026-12-02T09:00:00.000Z");
    expect(writtenWindowDue(st(), 2, 3, 2, "2026-12-02T08:59:00Z")).toBe(false);
    expect(writtenWindowDue(st(), 2, 3, 2, "2026-12-02T09:00:00Z")).toBe(true);
    expect(writtenWindowDue(st(), 1, 3, 2, "2026-12-09T00:00:00Z")).toBe(false); // Tier 1
    expect(writtenWindowDue(st(), 2, 1, 1, "2026-12-09T00:00:00Z")).toBe(false); // single seat
    expect(writtenWindowDue(st(), 2, 3, 0, "2026-12-09T00:00:00Z")).toBe(false); // everyone decided
    const met = st({ meeting: { round: 1, userId: "u-marcom", role: "marcom", reason: "x", at: "" } });
    expect(writtenWindowDue(met, 2, 3, 2, "2026-12-09T00:00:00Z")).toBe(false);
  });
});

describe("quarterly launch budget", () => {
  const launch = (over: Partial<Launch> = {}) =>
    ({
      spec: { capexEgp: 50_000, forecastUnitsPerStorePerDay: 10, ingredients: [{ qty: 1, unitCostEgp: 20 }] },
      pilotDesign: { testStoreIds: ["S01", "S02"], durationDays: 14 },
      ...over,
    }) as unknown as Launch;
  it("costs capex plus pilot stock, and counts only spends recorded this quarter", () => {
    expect(pilotStockEgp(launch())).toBe(20 * 10 * 2 * 14);
    expect(launchCostEgp(launch())).toBe(50_000 + 5_600);
    expect(quarterOf("2026-12-02")).toBe("2026-Q4");
    const spent = (at: string) => launch({ budgetSpend: [{ at, capexEgp: 50_000, pilotStockEgp: 5_600 }] });
    // A lock date alone (sample data) spends nothing; only recorded spends count.
    const others = [spent("2026-10-05T00:00:00Z"), spent("2026-09-30T12:00:00Z"), launch({ lockedAt: "2026-11-01T00:00:00Z" })];
    expect(budgetUsedEgp(others, "2026-12-02")).toBe(55_600);
  });
  it("after an Iterate, capex isn't spent twice; the new pilot's stock is", () => {
    const again = launch({ budgetSpend: [{ at: "2026-10-05T00:00:00Z", capexEgp: 50_000, pilotStockEgp: 5_600 }] });
    expect(launchCostEgp(again)).toBe(5_600);
  });
  it("uses Cairo dates: 23:30 UTC on 30 Sep is 1 Oct in Cairo (Q4)", () => {
    expect(cairoDate("2026-09-30T23:30:00Z")).toBe("2026-10-01");
    expect(quarterOf("2026-09-30T23:30:00Z")).toBe("2026-Q4");
    // Gate 1 at 00:30 Sunday in Cairo (Saturday 22:30 UTC) counts from Sunday: 5 working days → next Sunday.
    expect(earliestPilotStart({ lockedAt: "2026-12-05T22:30:00Z" } as Launch)).toBe("2026-12-13");
  });
});

describe("lowered agents need the owning team to confirm (autonomy enforcement)", () => {
  const base = {
    id: "L-x",
    version: 4,
    tier: 1,
    stage: "design",
    spec: { description: "", ingredients: [], standards: [], equipment: [], forecastUnitsPerStorePerDay: 0, proposedPriceEgp: 0 },
  } as unknown as Launch;
  const ctx = (levels: Record<string, number>): GateContext => ({ others: [], stores: [], maxLivePilotsPerArea: 2, today: "2026-12-02", menuSlots: 3, agentLevels: levels });
  const confirms = (l: Launch, levels: Record<string, number>) => gateChecks("G1", l, ctx(levels)).filter((c) => c.label.endsWith("result confirmed"));
  it("adds a check only for agents below Level 3, and the confirmation lapses when the record changes", () => {
    expect(confirms(base, { finance: 3, tiering: 3, capacity: 3 })).toHaveLength(0);
    expect(confirms(base, { finance: 2, tiering: 3, capacity: 3 }).map((c) => c.ok)).toEqual([false]);
    const done = { ...base, agentConfirmations: [{ agent: "finance", basis: confirmationBasis("finance", base, "2026-12-02"), userId: "u-f", at: "" }] };
    expect(isConfirmed("finance", done, "2026-12-02")).toBe(true);
    expect(confirms(done, { finance: 2 }).map((c) => c.ok)).toEqual([true]);
    expect(isConfirmed("finance", { ...done, version: 5 }, "2026-12-02")).toBe(false);
  });
  it("lapses when the agent's result changes without a new version (limits or budget moved)", () => {
    const tiered = { ...base, tier: 2 } as Launch;
    const c = { agent: "tiering", basis: confirmationBasis("tiering", tiered, "2026-12-02"), userId: "u-q", at: "" };
    expect(isConfirmed("tiering", { ...tiered, agentConfirmations: [c] }, "2026-12-02")).toBe(true);
    expect(isConfirmed("tiering", { ...tiered, tier: 1, agentConfirmations: [c] } as Launch, "2026-12-02")).toBe(false);
  });
  it("only the owning team confirms; an agent at Level 3 has nothing to confirm", () => {
    expect(canConfirmAgent(as("finance"), "finance", 2).ok).toBe(true);
    expect(canConfirmAgent(as("launch_owner"), "finance", 2).ok).toBe(false);
    expect(canConfirmAgent(as("ceo"), "capacity", 1).ok).toBe(false);
    expect(canConfirmAgent(as("ops_excellence"), "capacity", 1).ok).toBe(true);
    expect(canConfirmAgent(as("finance"), "finance", 3).ok).toBe(false);
    expect(canConfirmAgent(as("finance"), "brief", 1).ok).toBe(false);
  });
});
