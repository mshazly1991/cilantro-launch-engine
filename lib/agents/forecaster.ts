/**
 * Forecaster agent (Design, Level 1: draft only). Estimates units per store per day from comparable products,
 * with the method shown: which comparables, which adjustments, and a range. The Launch Owner applies it;
 * after Spec lock the forecast can't change (the record is frozen).
 */
import type { ForecastDraft, Launch } from "@/lib/types";
import { buildReadout } from "@/lib/rules/pilot";
import { assessOnMenu, ON_MENU } from "@/lib/rules/portfolio";
import { categoryTrendPct, TYPICAL_UNITS } from "@/lib/agents/scout";

export const FORECAST_SOURCE = "POS – sample data (comparable products)";
/** How much demand moves for each 1% price difference against the comparables. */
export const PRICE_ELASTICITY = -0.5;
const RANGE_PCT = 25;

const round1 = (n: number) => Math.round(n * 10) / 10;

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** What a comparable actually sells: on the menu or in a running pilot if we have it, else its own forecast. */
function comparableUnits(l: Launch, minMarginPct: number, today: string): { units: number; basis: string } | undefined {
  if (ON_MENU.includes(l.stage)) return { units: assessOnMenu(l, minMarginPct, today).unitsPerStoreDay, basis: "On the menu" };
  if (l.stage === "pilot") {
    const r = buildReadout(l, today, minMarginPct);
    if (r.daysRun > 0) return { units: round1(r.metrics.units_per_store_day), basis: `Pilot, day ${r.daysRun}` };
  }
  if (l.spec.forecastUnitsPerStorePerDay > 0) return { units: l.spec.forecastUnitsPerStorePerDay, basis: "Its own forecast (not yet tested)" };
  return undefined;
}

export function draftForecast(launch: Launch, others: Launch[], minMarginPct: number, today: string): Omit<ForecastDraft, "generatedAt"> {
  const comparables = others
    .filter((l) => l.id !== launch.id && l.category === launch.category && l.stage !== "stopped")
    .map((l) => ({ l, c: comparableUnits(l, minMarginPct, today) }))
    .filter((x): x is { l: Launch; c: { units: number; basis: string } } => !!x.c)
    .map(({ l, c }) => ({ launchId: l.id, name: l.name, units: c.units, basis: c.basis, price: l.spec.proposedPriceEgp }));

  const base = comparables.length ? median(comparables.map((c) => c.units)) : TYPICAL_UNITS[launch.category];
  const adjustments: ForecastDraft["adjustments"] = [];
  const priced = comparables.filter((c) => c.price > 0);
  if (priced.length && launch.spec.proposedPriceEgp > 0) {
    const avg = priced.reduce((s, c) => s + c.price, 0) / priced.length;
    const diff = ((launch.spec.proposedPriceEgp - avg) / avg) * 100;
    const pct = Math.max(-15, Math.min(15, Math.round(diff * PRICE_ELASTICITY)));
    if (pct !== 0) adjustments.push({ label: `Price ${Math.round(diff)}% ${diff > 0 ? "above" : "below"} the comparables (${Math.round(avg)} EGP average)`, pct });
  }
  const trend = categoryTrendPct(launch.category, today);
  if (trend !== 0) adjustments.push({ label: `Category sales ${trend > 0 ? "up" : "down"} ${Math.abs(trend)}% over 3 months`, pct: Math.round(trend / 2) });

  const total = adjustments.reduce((s, a) => s + a.pct, 0);
  const point = round1(base * (1 + total / 100));
  return {
    unitsPerStorePerDay: point,
    low: round1(point * (1 - RANGE_PCT / 100)),
    high: round1(point * (1 + RANGE_PCT / 100)),
    comparables: comparables.map(({ launchId, name, units, basis }) => ({ launchId, name, units, basis })),
    adjustments,
    method: comparables.length
      ? `Median of ${comparables.length} comparable product${comparables.length === 1 ? "" : "s"} in the category (${round1(base)} units), then the adjustments below. Range ±${RANGE_PCT}%.`
      : `No comparable products yet: the category's typical new item (${base} units), then the adjustments below. Range ±${RANGE_PCT}%.`,
    source: FORECAST_SOURCE,
    preparedBy: "agent:forecaster",
    recordVersion: launch.version,
  };
}
