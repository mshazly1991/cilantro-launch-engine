/**
 * Quarterly launch budget (Finance's rule). A launch spends its cost when it passes Gate 1 (Spec lock):
 * capex plus the stock for the pilot. Each spend is recorded on the launch with its date, so the quarter's
 * total doesn't depend on lock dates (which Iterate clears and sample data only approximates).
 * The Finance agent blocks a launch whose cost is more than what is left. Quarters follow the Cairo calendar.
 */
import type { Launch } from "@/lib/types";
import { bomCostEgp } from "@/lib/rules/cost";
import { cairoDate } from "@/lib/rules/dates";

/** Calendar quarter of a date or timestamp, in Cairo, e.g. "2026-Q4". */
export function quarterOf(iso: string): string {
  const d = cairoDate(iso);
  return `${d.slice(0, 4)}-Q${Math.floor((Number(d.slice(5, 7)) - 1) / 3) + 1}`;
}

/** Ingredient cost of the pilot: cost per unit × forecast per store per day × test stores × pilot days. */
export function pilotStockEgp(launch: Launch): number {
  const stores = launch.pilotDesign?.testStoreIds.length ?? 0;
  const days = launch.pilotDesign?.durationDays ?? 0;
  return Math.round(bomCostEgp(launch.spec) * launch.spec.forecastUnitsPerStorePerDay * stores * days);
}

/** Capex already spent at an earlier Gate 1 (before an Iterate). It isn't spent twice. */
export const capexSpentEgp = (launch: Launch) => (launch.budgetSpend ?? []).reduce((s, e) => s + e.capexEgp, 0);

/** What passing Gate 1 now would spend: capex not yet spent, plus this pilot's stock. */
export function spendAtLock(launch: Launch): { capexEgp: number; pilotStockEgp: number } {
  return { capexEgp: Math.max(0, Math.round(launch.spec.capexEgp || 0) - capexSpentEgp(launch)), pilotStockEgp: pilotStockEgp(launch) };
}

export function launchCostEgp(launch: Launch): number {
  const s = spendAtLock(launch);
  return s.capexEgp + s.pilotStockEgp;
}

/** Budget already spent this quarter by other launches (recorded at their Gate 1). */
export function budgetUsedEgp(others: Launch[], today: string): number {
  const q = quarterOf(today);
  return others
    .flatMap((l) => l.budgetSpend ?? [])
    .filter((e) => quarterOf(e.at) === q)
    .reduce((sum, e) => sum + e.capexEgp + e.pilotStockEgp, 0);
}

export interface BudgetInput {
  launchCostEgp: number;
  capexEgp: number;
  pilotStockEgp: number;
  limitEgp: number;
  usedEgp: number;
  quarter: string;
}

export function budgetInput(launch: Launch, others: Launch[], limitEgp: number, today: string): BudgetInput {
  const s = spendAtLock(launch);
  return {
    launchCostEgp: s.capexEgp + s.pilotStockEgp,
    capexEgp: s.capexEgp,
    pilotStockEgp: s.pilotStockEgp,
    limitEgp,
    usedEgp: budgetUsedEgp(others, today),
    quarter: quarterOf(today),
  };
}
