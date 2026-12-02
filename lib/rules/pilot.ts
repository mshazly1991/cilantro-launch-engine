/**
 * Pilot readout rules (Pilot Readout agent, level 3: act and report).
 * MVP: daily POS data for test and control stores is SIMULATED, deterministically from the launch id,
 * so the same launch always shows the same numbers. Later the data comes from Zaki certified metrics.
 * Results are always judged against the thresholds LOCKED at Gate 1.
 */
import type { Category, GateProposal, Launch, Store, Threshold, ThresholdMetric, User } from "@/lib/types";
import { marginPct } from "@/lib/rules/cost";
import { cairoToday } from "@/lib/rules/dates";

export const PILOT_SOURCE = "POS – simulated sample data";

/** Every Gate 3 memo must carry this section (integrity rule 6). */
export const CASE_AGAINST_HEADING = "## The Case Against";

/** Who asks the Pilot Readout agent for the Gate 3 memo. The agent drafts; it never decides. */
export function canRequestMemo(user: User, launch: Launch, daysRun: number): { ok: boolean; why?: string } {
  if (user.role !== "launch_owner" && user.role !== "experiment_lead") {
    return { ok: false, why: "The Launch Owner or the Experiment Lead asks for the memo." };
  }
  if (launch.stage !== "pilot") return { ok: false, why: "The pilot isn't running." };
  if (daysRun < EARLY_CALL_DAY) return { ok: false, why: `The memo can be drafted from day ${EARLY_CALL_DAY}.` };
  const g3 = launch.gates?.G3.status;
  if (g3 === "in_review" || g3 === "waiting_exception") return { ok: false, why: "The council is deciding on the current memo." };
  return { ok: true };
}

/**
 * Demo helper: only the Experiment Lead moves the simulated pilot clock. The CEO sits at Gate 3 for Tier 3,
 * so can't also rush the pilot to the day the decision opens.
 */
export function canAdvanceClock(user: User, launch: Launch): { ok: boolean; why?: string } {
  if (user.role !== "experiment_lead") return { ok: false, why: "Only the Experiment Lead moves the demo clock." };
  if (launch.stage !== "pilot") return { ok: false, why: "The pilot isn't running." };
  const g3 = launch.gates?.G3.status;
  if (g3 === "in_review" || g3 === "waiting_exception") return { ok: false, why: "The council is deciding." };
  return { ok: true };
}

/** A pilot can be called early from this day. */
export const EARLY_CALL_DAY = 7;

/** Sales of the whole category range per store per day before the pilot (EGP), sample data. */
export const RANGE_BASELINE_EGP: Record<Category, number> = {
  hot_beverage: 40000,
  cold_beverage: 25000,
  food: 20000,
  bakery: 12000,
  dessert: 10000,
};
export const TRANSACTIONS_PER_STORE_DAY = 600;
/** Share of the new item's sales taken from items already on the menu. */
const CANNIBALISATION = 0.4;

// ---------- deterministic randomness ----------

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Uniform 0..1 from a key. */
function rnd(key: string): number {
  let t = hash(key) + 0x6d2b79f5;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const between = (key: string, lo: number, hi: number) => lo + (hi - lo) * rnd(key);

// ---------- days ----------

const DAY_MS = 86_400_000;

/** Days the pilot has run, capped at its duration. `today` is YYYY-MM-DD. */
export function pilotDaysRun(launch: Launch, today: string): number {
  const pd = launch.pilotDesign;
  if (!pd?.startDate || launch.stage === "design" || launch.stage === "prepare") return 0;
  const days = Math.floor((Date.parse(today) - Date.parse(pd.startDate)) / DAY_MS) + (launch.pilotClockOffsetDays ?? 0);
  return Math.max(0, Math.min(pd.durationDays, days));
}

/** Today's date in Cairo (YYYY-MM-DD). */
export const todayIso = () => cairoToday();

// ---------- simulated POS data ----------

export interface StoreDay {
  day: number;
  storeId: string;
  isControl: boolean;
  units: number;
  transactions: number;
  rangeRevenueEgp: number;
  baselineEgp: number;
  complaints: number;
}

/** How well this product really sells against its forecast (hidden "truth" of the simulation). */
export function performanceFactor(launch: Launch): number {
  return launch.sampleProfile?.pilotFactor ?? round(between(`${launch.id}:perf`, 0.75, 1.25), 3);
}

export function simulatePilot(launch: Launch, days: number): StoreDay[] {
  const pd = launch.pilotDesign;
  if (!pd) return [];
  const f = performanceFactor(launch);
  const complaintRate = between(`${launch.id}:complaints`, 0.5, 4.5) / 1000;
  const price = launch.spec.proposedPriceEgp;
  const rows: StoreDay[] = [];
  for (let day = 1; day <= days; day++) {
    const ramp = Math.min(1, 0.7 + 0.075 * (day - 1)); // awareness builds over the first days
    for (const storeId of [...pd.testStoreIds, ...pd.controlStoreIds]) {
      const isControl = pd.controlStoreIds.includes(storeId);
      const k = `${launch.id}:${storeId}:${day}`;
      const baselineEgp = Math.round(RANGE_BASELINE_EGP[launch.category] * between(`${launch.id}:${storeId}:size`, 0.8, 1.2));
      const units = isControl ? 0 : Math.round(launch.spec.forecastUnitsPerStorePerDay * f * ramp * between(`${k}:u`, 0.85, 1.15));
      const netNew = units * price * (1 - CANNIBALISATION);
      rows.push({
        day,
        storeId,
        isControl,
        units,
        transactions: Math.round(TRANSACTIONS_PER_STORE_DAY * between(`${k}:t`, 0.9, 1.1)),
        rangeRevenueEgp: Math.round(baselineEgp * between(`${k}:r`, 0.95, 1.05) + netNew),
        baselineEgp,
        complaints: Math.floor(units * complaintRate + rnd(`${k}:c`)),
      });
    }
  }
  return rows;
}

// ---------- metrics ----------

const round = (n: number, dp = 1) => Math.round(n * 10 ** dp) / 10 ** dp;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export interface DayPoint {
  day: number;
  unitsPerStore: number;
  /** Range sales as % of pre-pilot level, averaged over stores. 100 = no change. */
  testIndex: number;
  controlIndex: number;
  complaintsPer1000: number;
}

export function dailySeries(rows: StoreDay[]): DayPoint[] {
  const days = [...new Set(rows.map((r) => r.day))].sort((a, b) => a - b);
  return days.map((day) => {
    const d = rows.filter((r) => r.day === day);
    const test = d.filter((r) => !r.isControl);
    const ctl = d.filter((r) => r.isControl);
    const units = sum(test.map((r) => r.units));
    return {
      day,
      unitsPerStore: round(mean(test.map((r) => r.units))),
      testIndex: round(mean(test.map((r) => (r.rangeRevenueEgp / r.baselineEgp) * 100))),
      controlIndex: round(mean(ctl.map((r) => (r.rangeRevenueEgp / r.baselineEgp) * 100))),
      complaintsPer1000: units ? round((sum(test.map((r) => r.complaints)) / units) * 1000) : 0,
    };
  });
}

export type Metrics = Record<ThresholdMetric, number>;

export function pilotMetrics(rows: StoreDay[]): Metrics {
  const test = rows.filter((r) => !r.isControl);
  const ctl = rows.filter((r) => r.isControl);
  const units = sum(test.map((r) => r.units));
  const growth = (rs: StoreDay[]) => mean(rs.map((r) => r.rangeRevenueEgp / r.baselineEgp - 1)) * 100;
  return {
    units_per_store_day: round(mean(test.map((r) => r.units))),
    attachment_pct: round((units / Math.max(1, sum(test.map((r) => r.transactions)))) * 100, 2),
    // Net growth across the range, not just the new item (cannibalisation check).
    uplift_vs_control_pct: round(growth(test) - growth(ctl), 2),
    complaints_per_1000: units ? round((sum(test.map((r) => r.complaints)) / units) * 1000, 2) : 0,
  };
}

export interface ThresholdResult extends Threshold {
  actual: number;
  ok: boolean;
  /** How far from the bar, as a share of the bar (negative = short). */
  gapPct: number;
}

export function judgeThresholds(thresholds: Threshold[], m: Metrics): ThresholdResult[] {
  return thresholds.map((t) => {
    const actual = m[t.metric];
    const ok = t.operator === ">=" ? actual >= t.value : actual <= t.value;
    const gapPct = t.value === 0 ? 0 : round(((t.operator === ">=" ? actual - t.value : t.value - actual) / Math.abs(t.value)) * 100);
    return { ...t, actual, ok, gapPct };
  });
}

// ---------- stop rule (written in words at Gate 1) ----------

export interface ParsedStopRule {
  metric: "complaints_per_1000" | "units_per_store_day";
  direction: "above" | "below";
  value: number;
  days: number;
}

/** Understands rules like "Complaints above 5 per 1,000 units for 3 days in a row". */
export function parseStopRule(rule: string): ParsedStopRule | undefined {
  const m = rule
    .toLowerCase()
    .replace(/,/g, "")
    .match(/(above|below|over|under)\s+(\d+(?:\.\d+)?).*?(\d+)\s+days?/);
  if (!m) return undefined;
  return {
    metric: /complaint/.test(rule.toLowerCase()) ? "complaints_per_1000" : "units_per_store_day",
    direction: m[1] === "above" || m[1] === "over" ? "above" : "below",
    value: Number(m[2]),
    days: Number(m[3]),
  };
}

export interface StopRuleStatus {
  understood: boolean;
  triggered: boolean;
  /** Longest run of days in a row breaking the rule. */
  longestRun: number;
  triggeredOnDay?: number;
  rule?: ParsedStopRule;
}

export function stopRuleStatus(rule: string, series: DayPoint[]): StopRuleStatus {
  const parsed = parseStopRule(rule);
  if (!parsed) return { understood: false, triggered: false, longestRun: 0 };
  let run = 0;
  let longest = 0;
  let on: number | undefined;
  for (const p of series) {
    const v = parsed.metric === "complaints_per_1000" ? p.complaintsPer1000 : p.unitsPerStore;
    const breaks = parsed.direction === "above" ? v > parsed.value : v < parsed.value;
    run = breaks ? run + 1 : 0;
    longest = Math.max(longest, run);
    if (on === undefined && run >= parsed.days) on = p.day;
  }
  return { understood: true, triggered: on !== undefined, longestRun: longest, triggeredOnDay: on, rule: parsed };
}

// ---------- the readout ----------

/** "On track", "At risk" or "Stop rule hit", shown on the daily readout. */
export type PilotStatus = "on_track" | "at_risk" | "stop_rule_hit";

export const PILOT_STATUS_LABEL: Record<PilotStatus, string> = {
  on_track: "On track",
  at_risk: "At risk",
  stop_rule_hit: "Stop rule hit",
};

export interface Readout {
  daysRun: number;
  durationDays: number;
  complete: boolean;
  canCallEarly: boolean;
  series: DayPoint[];
  metrics: Metrics;
  results: ThresholdResult[];
  stop: StopRuleStatus;
  /** The Scale conditions, each met or not. */
  conditions: ScaleCondition[];
  status: PilotStatus;
  recommendation: GateProposal;
  why: string;
  source: string;
  /** Supply Chain's stock-cover rule, for the rollout plan. */
  stockCoverDays: number;
}

/** Complaints per 1,000 units across the existing range (sample data; later Zaki). */
export const COMPLAINTS_BASELINE_PER_1000 = 3;
/** Units count as on target at 95% of it. */
export const UNITS_TOLERANCE = 0.95;

export interface ScaleCondition {
  label: string;
  ok: boolean;
  detail: string;
}

export interface ScaleFacts {
  metrics: Metrics;
  thresholds: Threshold[];
  forecastUnits: number;
  marginPct: number;
  minMarginPct: number;
  /** Quality's rule on the Rules page. */
  complaintsBaseline?: number;
}

/** Rules page values the readout uses (owned by Quality and Supply Chain). */
export interface ReadoutRules {
  complaintsBaseline?: number;
  stockCoverDays?: number;
}

/**
 * The five Scale conditions, computed by code (never by the AI):
 * units ≥ 95% of target, attachment ≥ target, test beats control, margin ≥ floor, complaints not above baseline.
 * Each uses the locked threshold where one exists.
 */
export function scaleConditions(f: ScaleFacts): ScaleCondition[] {
  const t = (m: ThresholdMetric) => f.thresholds.find((x) => x.metric === m)?.value;
  const m = f.metrics;
  const unitsTarget = t("units_per_store_day") ?? f.forecastUnits;
  const attachTarget = t("attachment_pct") ?? round((f.forecastUnits / TRANSACTIONS_PER_STORE_DAY) * 100, 2);
  const upliftTarget = t("uplift_vs_control_pct") ?? 0;
  const complaintsCap = t("complaints_per_1000") ?? f.complaintsBaseline ?? COMPLAINTS_BASELINE_PER_1000;
  return [
    {
      label: "Units at 95% of target or more",
      ok: m.units_per_store_day >= unitsTarget * UNITS_TOLERANCE,
      detail: `${m.units_per_store_day} per store per day against ${unitsTarget}`,
    },
    { label: "Attachment at target or more", ok: m.attachment_pct >= attachTarget, detail: `${m.attachment_pct}% against ${attachTarget}%` },
    {
      label: "Test stores beat control stores",
      ok: m.uplift_vs_control_pct > 0 && m.uplift_vs_control_pct >= upliftTarget,
      detail: `Range sales ${m.uplift_vs_control_pct >= 0 ? "+" : ""}${m.uplift_vs_control_pct}% vs control${upliftTarget ? ` (target ${upliftTarget}%)` : ""}`,
    },
    { label: "Margin at the Finance floor or more", ok: f.marginPct >= f.minMarginPct, detail: `${f.marginPct}% against ${f.minMarginPct}%` },
    {
      label: "Complaints not above baseline",
      ok: m.complaints_per_1000 <= complaintsCap,
      detail: `${m.complaints_per_1000} per 1,000 units against ${complaintsCap}`,
    },
  ];
}

export function buildReadout(launch: Launch, today: string, minMarginPct = 0, rules: ReadoutRules = {}): Readout {
  const daysRun = pilotDaysRun(launch, today);
  const rows = simulatePilot(launch, daysRun);
  const series = dailySeries(rows);
  const metrics = pilotMetrics(rows);
  const pd = launch.pilotDesign;
  const results = judgeThresholds(pd?.thresholds ?? [], metrics);
  const stop = stopRuleStatus(pd?.stopRule ?? "", series);
  const conditions = scaleConditions({
    metrics,
    thresholds: pd?.thresholds ?? [],
    forecastUnits: launch.spec.forecastUnitsPerStorePerDay,
    marginPct: marginPct(launch.spec),
    minMarginPct,
    complaintsBaseline: rules.complaintsBaseline,
  });
  const { recommendation, why } = recommend(conditions, stop);
  const durationDays = pd?.durationDays ?? 14;
  return {
    daysRun,
    durationDays,
    complete: daysRun >= durationDays,
    canCallEarly: daysRun >= EARLY_CALL_DAY,
    series,
    metrics,
    results,
    stop,
    conditions,
    status: stop.triggered ? "stop_rule_hit" : conditions.every((c) => c.ok) ? "on_track" : "at_risk",
    recommendation,
    why,
    source: PILOT_SOURCE,
    stockCoverDays: rules.stockCoverDays ?? 60,
  };
}

/**
 * The agent's recommendation, computed by code. Level 1: it drafts, the council decides.
 * STOP if the stop rule fired (a food-safety issue is stopped by Quality's veto). SCALE only if all five conditions hold. Else ITERATE.
 */
export function recommend(conditions: ScaleCondition[], stop: StopRuleStatus): { recommendation: GateProposal; why: string } {
  if (stop.triggered) return { recommendation: "stop", why: `The locked stop rule fired on day ${stop.triggeredOnDay}.` };
  const missed = conditions.filter((c) => !c.ok);
  if (missed.length === 0) return { recommendation: "scale", why: "All five Scale conditions are met." };
  return {
    recommendation: "iterate",
    why: `${missed.length} of ${conditions.length} Scale conditions not met: ${missed.map((c) => c.label.toLowerCase()).join("; ")}.`,
  };
}

/** Rollout order: areas 1 → 5, one area per week, pilot stores first. */
export function rolloutPlan(stores: Store[], m: Metrics) {
  const areas = [...new Set(stores.map((s) => s.area))].sort((a, b) => a - b);
  return areas.map((area, i) => {
    const inArea = stores.filter((s) => s.area === area);
    return {
      week: i + 1,
      area,
      stores: inArea.length,
      weeklyUnits: Math.round(m.units_per_store_day * inArea.length * 7),
    };
  });
}
