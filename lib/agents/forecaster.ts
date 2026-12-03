/**
 * Forecaster agent (Design, Level 1: draft only). Estimates units per store per day from comparable products,
 * with the method shown: which comparables, which adjustments, and a range. It then turns that into total sales
 * (pilot and a month on every store) and the materials to buy. The Launch Owner applies it; after Spec lock the
 * forecast can't change (the record is frozen).
 */
import type { ForecastDraft, Launch } from "@/lib/types";
import type { Sources } from "@/lib/sources/types";
import { buildReadout } from "@/lib/rules/pilot";
import { assessOnMenu, ON_MENU } from "@/lib/rules/portfolio";
import { TYPICAL_UNITS } from "@/lib/agents/scout";
import { categoryTrend, median, recentLaunches, salesLabel, storeCount } from "@/lib/sources";

export const FORECAST_SOURCE = "POS – sample data (comparable products)";
/** How much demand moves for each 1% price difference against the comparables. */
export const PRICE_ELASTICITY = -0.5;
const RANGE_PCT = 25;
const VAT = 1.14;
const DAYS_PER_MONTH = 30;
/** Used for the pilot totals until the pilot is designed. */
export const DEFAULT_PILOT = { stores: 4, days: 28 };

const round1 = (n: number) => Math.round(n * 10) / 10;
/** Quantities to buy: whole units for big numbers, one decimal for small ones. */
const qty = (n: number) => (n >= 100 ? Math.round(n) : round1(n));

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

export interface ForecastOptions {
  /** Zaki and persona snapshots; missing ones fall back to sample data. */
  sources?: Sources;
  /** Stores in the sample store list, used when Zaki isn't connected. */
  sampleStoreCount?: number;
}

export function draftForecast(
  launch: Launch,
  others: Launch[],
  minMarginPct: number,
  today: string,
  opts: ForecastOptions = {},
): Omit<ForecastDraft, "generatedAt"> {
  const sources = opts.sources ?? {};
  type Comp = { launchId?: string; name: string; units: number; basis: string; price: number };
  const internal: Comp[] = others
    .filter((l) => l.id !== launch.id && l.category === launch.category && l.stage !== "stopped")
    .map((l) => ({ l, c: comparableUnits(l, minMarginPct, today) }))
    .filter((x): x is { l: Launch; c: { units: number; basis: string } } => !!x.c)
    .map(({ l, c }) => ({ launchId: l.id, name: l.name, units: c.units, basis: c.basis, price: l.spec.proposedPriceEgp }));
  // Real launches from the till: items in the category first sold in the last 12 months.
  const fromZaki: Comp[] = recentLaunches(sources, launch.category, today).map((p) => ({
    name: p.name,
    units: round1(p.unitsPerStorePerDay),
    basis: `Zaki: first sold ${p.firstSoldDate}, ${p.daysOnSale} days on sale in ${p.storesSelling} stores${p.variants > 1 ? `, ${p.variants} sizes combined` : ""}`,
    price: p.avgPriceEgp,
  }));
  // With real sales from the till, another launch's untested forecast is a guess, not a comparable.
  const comparables = fromZaki.length ? [...fromZaki, ...internal.filter((c) => !c.basis.startsWith("Its own forecast"))] : internal;

  const base = comparables.length ? median(comparables.map((c) => c.units)) : TYPICAL_UNITS[launch.category];
  const adjustments: ForecastDraft["adjustments"] = [];
  const priced = comparables.filter((c) => c.price > 0);
  if (priced.length && launch.spec.proposedPriceEgp > 0) {
    const avg = priced.reduce((s, c) => s + c.price, 0) / priced.length;
    const diff = ((launch.spec.proposedPriceEgp - avg) / avg) * 100;
    const pct = Math.max(-15, Math.min(15, Math.round(diff * PRICE_ELASTICITY)));
    if (pct !== 0) adjustments.push({ label: `Price ${Math.round(diff)}% ${diff > 0 ? "above" : "below"} the comparables (${Math.round(avg)} EGP average)`, pct });
  }
  const trend = categoryTrend(sources, launch.category, today);
  if (Math.round(trend.pct) !== 0) {
    adjustments.push({ label: `Category sales ${trend.pct > 0 ? "up" : "down"} ${Math.abs(trend.pct)}% (${trend.period}; ${trend.source})`, pct: Math.round(trend.pct / 2) });
  }

  const total = adjustments.reduce((s, a) => s + a.pct, 0);
  const point = round1(base * (1 + total / 100));

  // Total sales: the pilot as designed (or a default pilot), and a month on every trading store.
  const design = launch.pilotDesign;
  const pilotStores = design?.testStoreIds.length || DEFAULT_PILOT.stores;
  const pilotDays = design?.durationDays || DEFAULT_PILOT.days;
  const stores = storeCount(sources, opts.sampleStoreCount ?? 20);
  const netPrice = launch.spec.proposedPriceEgp / VAT;
  const pilotUnits = Math.round(point * pilotStores * pilotDays);
  const monthlyUnits = Math.round(point * stores.n * DAYS_PER_MONTH);
  const totals: NonNullable<ForecastDraft["totals"]> = {
    pilotStores,
    pilotDays,
    pilotUnits,
    pilotNetSalesEgp: Math.round(pilotUnits * netPrice),
    rolloutStores: stores.n,
    monthlyUnits,
    monthlyNetSalesEgp: Math.round(monthlyUnits * netPrice),
    source: `${design ? "Pilot design" : `Default pilot (${DEFAULT_PILOT.stores} stores, ${DEFAULT_PILOT.days} days) until the pilot is designed`}; ${stores.source}; price from the Spec, net of 14% VAT`,
  };
  const materials: NonNullable<ForecastDraft["materials"]> = launch.spec.ingredients.map((i) => ({
    ingredient: i.name,
    unit: i.unit,
    perUnit: i.qty,
    pilotQty: qty(i.qty * pilotUnits),
    monthlyQty: qty(i.qty * monthlyUnits),
    isNew: i.isNew,
  }));

  const usedInternal = comparables.some((c) => c.launchId);
  const sourceParts = [fromZaki.length && sources.sales ? salesLabel(sources.sales, "recent launches") : undefined, usedInternal || !fromZaki.length ? FORECAST_SOURCE : undefined];
  return {
    unitsPerStorePerDay: point,
    low: round1(point * (1 - RANGE_PCT / 100)),
    high: round1(point * (1 + RANGE_PCT / 100)),
    comparables: comparables.map(({ launchId, name, units, basis }) => ({ launchId, name, units, basis })),
    adjustments,
    method: comparables.length
      ? `Median of ${comparables.length} comparable product${comparables.length === 1 ? "" : "s"} in the category (${round1(base)} units), then the adjustments below. Range ±${RANGE_PCT}%.`
      : `No comparable products yet: the category's typical new item (${base} units), then the adjustments below. Range ±${RANGE_PCT}%.`,
    source: sourceParts.filter(Boolean).join("; "),
    totals,
    materials,
    preparedBy: "agent:forecaster",
    recordVersion: launch.version,
  };
}
