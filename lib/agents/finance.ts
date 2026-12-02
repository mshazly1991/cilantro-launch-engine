/**
 * Finance agent (rule-based checker).
 * Finance people own the limits; this agent applies them to every launch on every change.
 * It can block, but it never sets the final price, and only a Finance person can override a block.
 */
import type { CategoryLimits, FinanceCheck, FinanceOverride, Spec } from "@/lib/types";
import { bomCostEgp, marginPct, priceWithinBand } from "@/lib/rules/cost";
import { egp, pct } from "@/lib/format";
import type { BudgetInput } from "@/lib/rules/budget";

export type FinanceResult = Pick<FinanceCheck, "result" | "items" | "costEgp" | "marginPct" | "priceEgp" | "launchCostEgp">;

/** `budget` adds the quarterly launch-budget check (launch cost against what is left this quarter). */
export function runFinanceCheck(spec: Spec, band: CategoryLimits, budget?: BudgetInput): FinanceResult {
  const costEgp = bomCostEgp(spec);
  const margin = marginPct(spec);
  const price = spec.proposedPriceEgp;

  const items = [
    {
      label: "Recipe is costed",
      ok: spec.ingredients.length > 0 && costEgp > 0,
      detail: costEgp > 0 ? `Cost per unit ${egp(costEgp)}` : "No costed ingredients yet",
    },
    {
      label: "Gross margin",
      ok: margin >= band.minMarginPct,
      detail: `${pct(margin)} against a minimum of ${pct(band.minMarginPct, 0)} (on the price without 14% VAT)`,
    },
    {
      label: "Price band",
      ok: priceWithinBand(spec, band),
      detail: `${egp(price)} against ${egp(band.priceBandMinEgp)}–${egp(band.priceBandMaxEgp)}`,
    },
  ];

  if (budget) {
    const left = Math.max(0, budget.limitEgp - budget.usedEgp);
    items.push({
      label: "Launch budget",
      ok: budget.launchCostEgp <= left,
      detail: `Launch cost ${egp(budget.launchCostEgp)} (capex ${egp(budget.capexEgp)} + pilot stock ${egp(budget.pilotStockEgp)}) against ${egp(left)} left of ${egp(budget.limitEgp)} in ${budget.quarter}`,
    });
  }

  return {
    result: items.every((i) => i.ok) ? "pass" : "block",
    items,
    costEgp,
    marginPct: margin,
    priceEgp: price,
    ...(budget ? { launchCostEgp: budget.launchCostEgp } : {}),
  };
}

/** Overrides granted before the budget check existed covered only these checks. */
const PRE_BUDGET_ITEMS = ["Recipe is costed", "Gross margin", "Price band"];

/**
 * An override covers one specific block: the checks that were failing when Finance granted it, at those numbers.
 * If a new check fails (say the budget runs out) or the price, margin or launch cost moves, it lapses.
 */
export function overrideStillApplies(override: FinanceOverride | undefined, next: FinanceResult): boolean {
  if (!override) return false;
  const covered = override.blockedItems ?? PRE_BUDGET_ITEMS;
  const failing = next.items.filter((i) => !i.ok).map((i) => i.label);
  return (
    next.result === "block" &&
    failing.every((label) => covered.includes(label)) &&
    override.marginPct === next.marginPct &&
    override.priceEgp === next.priceEgp &&
    (override.launchCostEgp === undefined || next.launchCostEgp === undefined || override.launchCostEgp === next.launchCostEgp)
  );
}

export type FinanceStatus = "pass" | "block" | "overridden" | "not_run";

export function financeStatus(check: FinanceCheck | undefined): FinanceStatus {
  if (!check) return "not_run";
  if (check.result === "pass") return "pass";
  return check.override ? "overridden" : "block";
}

export function failingReasons(check: Pick<FinanceCheck, "items">): string {
  return check.items
    .filter((i) => !i.ok)
    .map((i) => `${i.label}: ${i.detail}`)
    .join("; ");
}
