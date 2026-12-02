/**
 * Quarterly launch budget (Finance's rule). A launch spends its cost when it passes Gate 1 (Spec lock):
 * capex plus the stock for the pilot. The Finance agent blocks a launch whose cost is more than what is left.
 */
import type { Launch } from "@/lib/types";
import { bomCostEgp } from "@/lib/rules/cost";

/** Calendar quarter, e.g. "2026-Q4". */
export const quarterOf = (iso: string) => `${iso.slice(0, 4)}-Q${Math.floor((Number(iso.slice(5, 7)) - 1) / 3) + 1}`;

/** Ingredient cost of the pilot: cost per unit × forecast per store per day × test stores × pilot days. */
export function pilotStockEgp(launch: Launch): number {
  const stores = launch.pilotDesign?.testStoreIds.length ?? 0;
  const days = launch.pilotDesign?.durationDays ?? 0;
  return Math.round(bomCostEgp(launch.spec) * launch.spec.forecastUnitsPerStorePerDay * stores * days);
}

export function launchCostEgp(launch: Launch): number {
  return Math.round((launch.spec.capexEgp || 0) + pilotStockEgp(launch));
}

/** Budget already spent this quarter: launches (other than this one) that passed Gate 1 in the quarter. */
export function budgetUsedEgp(others: Launch[], today: string): number {
  const q = quarterOf(today);
  return others.filter((l) => l.lockedAt && quarterOf(l.lockedAt) === q).reduce((sum, l) => sum + launchCostEgp(l), 0);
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
  return {
    launchCostEgp: launchCostEgp(launch),
    capexEgp: launch.spec.capexEgp || 0,
    pilotStockEgp: pilotStockEgp(launch),
    limitEgp,
    usedEgp: budgetUsedEgp(others, today),
    quarter: quarterOf(today),
  };
}
