/**
 * Portfolio agent (rule-based, level 1: proposes only). At Day 30 and Day 90 after rollout it scores a
 * product on the menu against its targets and proposes KEEP, FIX or KILL, with the case against.
 * People decide at Gate 4. Also enforces the menu-slot cap: one in, one out.
 * MVP data is simulated per launch and labelled; later it comes from Zaki certified metrics.
 */
import type { Launch, MenuDecision, User } from "@/lib/types";
import { marginPct } from "@/lib/rules/cost";
import { between, performanceFactor, RANGE_BASELINE_EGP, TRANSACTIONS_PER_STORE_DAY } from "@/lib/rules/pilot";

export const CHECKPOINTS = [30, 90];
export const MENU_SOURCE = "POS – simulated sample data, last 30 days";
const DAY_MS = 86_400_000;

const round = (n: number, dp = 1) => Math.round(n * 10 ** dp) / 10 ** dp;

export const ON_MENU: Launch["stage"][] = ["rollout", "sustain"];

/** Days since the Scale decision, plus the demo offset. */
export function daysLive(l: Launch, today: string): number {
  if (!l.rolloutStartedAt || !ON_MENU.includes(l.stage)) return 0;
  const d = Math.floor((Date.parse(today) - Date.parse(l.rolloutStartedAt.slice(0, 10))) / DAY_MS);
  return Math.max(0, d + (l.liveClockOffsetDays ?? 0));
}

/** The next review day: Day 30, then Day 90. After a FIX, 30 days later. None after KEEP at Day 90 or KILL. */
export function nextCheckpoint(l: Launch): number | undefined {
  if (!ON_MENU.includes(l.stage)) return undefined;
  const last = l.reviews?.[l.reviews.length - 1];
  if (!last) return CHECKPOINTS[0];
  if (last.decision === "kill") return undefined;
  if (last.decision === "fix") return last.checkpoint + 30;
  return last.checkpoint < CHECKPOINTS[1] ? CHECKPOINTS[1] : undefined;
}

export function reviewDue(l: Launch, today: string): boolean {
  const cp = nextCheckpoint(l);
  return cp !== undefined && daysLive(l, today) >= cp;
}

// ---------- scoring ----------

export type CriterionStatus = "pass" | "watch" | "fail";

export interface Criterion {
  key: "sales" | "attachment" | "repeat" | "complaints" | "margin" | "net_growth";
  label: string;
  actual: string;
  target: string;
  status: CriterionStatus;
  source: string;
}

export interface MenuAssessment {
  daysLive: number;
  checkpoint?: number;
  due: boolean;
  criteria: Criterion[];
  proposal: MenuDecision;
  why: string;
  caseAgainst: string[];
  unitsPerStoreDay: number;
}

function grade(value: number, pass: number, watch: number, higherIsBetter = true): CriterionStatus {
  if (higherIsBetter) return value >= pass ? "pass" : value >= watch ? "watch" : "fail";
  return value <= pass ? "pass" : value <= watch ? "watch" : "fail";
}

/** How the product holds up once the novelty wears off (sample-data truth, never shown as a result). */
function sustainFactor(l: Launch): number {
  return l.sampleProfile?.sustainFactor ?? round(between(`${l.id}:sustain`, 0.55, 1.15), 3);
}

export function assessOnMenu(l: Launch, minMarginPct: number, today: string): MenuAssessment {
  const days = daysLive(l, today);
  const cp = nextCheckpoint(l);
  const sf = sustainFactor(l);
  const forecast = l.spec.forecastUnitsPerStorePerDay;
  const price = l.spec.proposedPriceEgp;
  const units = round(forecast * performanceFactor(l) * sf * between(`${l.id}:units:${cp}`, 0.95, 1.05));
  const salesPct = forecast > 0 ? round((units / forecast) * 100, 0) : 0;
  const attachment = round((units / TRANSACTIONS_PER_STORE_DAY) * 100, 2);
  const repeat = round(35 * sf * between(`${l.id}:repeat:${cp}`, 0.9, 1.1), 0);
  const complaints = round(between(`${l.id}:menu-complaints`, 0.5, 4) * (sf < 0.7 ? 1.6 : 1));
  const margin = marginPct(l.spec);
  // Weak products mostly move sales from items already on the menu, and can shrink the range.
  const cannibalisation = Math.min(1.3, Math.max(0.2, 0.4 + (1 - sf) * 1.2));
  const netGrowth = round(((units * price * (1 - cannibalisation)) / RANGE_BASELINE_EGP[l.category]) * 100, 2);

  const criteria: Criterion[] = [
    { key: "sales", label: "Sales vs forecast", actual: `${units} units/store/day (${salesPct}%)`, target: `${forecast} units; under 70% fails`, status: grade(salesPct, 90, 70), source: MENU_SOURCE },
    { key: "attachment", label: "Attachment rate", actual: `${attachment}%`, target: `${round((forecast / TRANSACTIONS_PER_STORE_DAY) * 100, 2)}% at forecast`, status: grade(salesPct, 90, 70), source: MENU_SOURCE },
    { key: "repeat", label: "Repeat buyers", actual: `${repeat}%`, target: "25% or more; under 15% fails", status: grade(repeat, 25, 15), source: "Loyalty app – simulated sample data" },
    { key: "complaints", label: "Complaints per 1,000", actual: `${complaints}`, target: "3 or fewer; over 5 fails", status: grade(complaints, 3, 5, false), source: MENU_SOURCE },
    { key: "margin", label: "Gross margin", actual: `${margin}%`, target: `${minMarginPct}% minimum (Finance)`, status: margin >= minMarginPct ? "pass" : "fail", source: "Recipe cost – sample data" },
    { key: "net_growth", label: "Net range growth (after cannibalisation)", actual: `${netGrowth}%`, target: "1% or more; below 0 fails", status: grade(netGrowth, 1, 0), source: MENU_SOURCE },
  ];
  const { proposal, why } = proposeMenu(criteria);
  return {
    daysLive: days,
    checkpoint: cp,
    due: cp !== undefined && days >= cp,
    criteria,
    proposal,
    why,
    caseAgainst: menuCaseAgainst(proposal, criteria, units),
    unitsPerStoreDay: units,
  };
}

/** KILL when sales are weak and it doesn't grow the range or bring people back, or 3+ fails. FIX on any fail or 2+ watches. */
export function proposeMenu(criteria: Criterion[]): { proposal: MenuDecision; why: string } {
  const by = (k: Criterion["key"]) => criteria.find((c) => c.key === k)!.status;
  const fails = criteria.filter((c) => c.status === "fail");
  const watches = criteria.filter((c) => c.status === "watch");
  if ((by("sales") === "fail" && (by("net_growth") === "fail" || by("repeat") === "fail")) || fails.length >= 3) {
    return { proposal: "kill", why: `Fails on ${fails.map((c) => c.label.toLowerCase()).join(", ")}.` };
  }
  if (fails.length > 0 || watches.length >= 2) {
    const weak = [...fails, ...watches].map((c) => c.label.toLowerCase());
    return { proposal: "fix", why: `Needs work on ${weak.join(", ")}.` };
  }
  return { proposal: "keep", why: "Meets its targets." };
}

/** Integrity rule 6: the strongest evidence against the proposal. Never empty. */
export function menuCaseAgainst(proposal: MenuDecision, criteria: Criterion[], units: number): string[] {
  const good = criteria.filter((c) => c.status === "pass");
  const bad = criteria.filter((c) => c.status !== "pass");
  const out: string[] = [];
  if (proposal === "keep") {
    if (bad[0]) out.push(`${bad[0].label} is only on watch: ${bad[0].actual} against ${bad[0].target}.`);
    out.push("It holds a menu slot that a new launch could use (one in, one out).");
  } else if (proposal === "kill") {
    if (good.length) out.push(`Still passes on ${good.map((c) => `${c.label.toLowerCase()} (${c.actual})`).join(", ")}.`);
    out.push(`It still sells ${units} units per store per day; some regulars will miss it.`);
    out.push("A recipe, price or placement fix costs less than a new launch.");
  } else {
    if (good.length) out.push(`For keeping as is: passes on ${good.map((c) => c.label.toLowerCase()).join(", ")}.`);
    const worst = criteria.find((c) => c.status === "fail");
    if (worst) out.push(`For killing now: ${worst.label.toLowerCase()} fails (${worst.actual}).`);
  }
  if (out.length === 0) out.push("No strong evidence against was found. The review should still challenge it.");
  return out;
}

// ---------- menu slots: one in, one out ----------

export interface MenuSlots {
  used: number;
  total: number;
  full: boolean;
}

/** New items on the menu (in rollout or kept) against the quarter's slots. */
export function menuSlots(launches: Launch[], total: number): MenuSlots {
  const used = launches.filter((l) => ON_MENU.includes(l.stage)).length;
  return { used, total, full: used >= total };
}

/** Demo helper: only the Experiment Lead moves the on-menu clock. The CEO sits at Gate 4 for Tier 3, so can't rush a review. */
export function canAdvanceLiveClock(user: User, launch: Launch): { ok: boolean; why?: string } {
  if (user.role !== "experiment_lead") return { ok: false, why: "Only the Experiment Lead moves the demo clock." };
  if (!ON_MENU.includes(launch.stage)) return { ok: false, why: "This product isn't on the menu." };
  const g4 = launch.gates?.G4.status;
  if (g4 === "in_review" || g4 === "waiting_exception") return { ok: false, why: "The review is deciding." };
  return { ok: true };
}
