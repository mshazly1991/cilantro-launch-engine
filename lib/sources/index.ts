/**
 * Pure helpers over the source snapshots, each falling back to labelled sample data when a source isn't
 * connected. Every value carries the label to show next to it (integrity rule 7: every number shows its source).
 */
import type { Category } from "@/lib/types";
import type { Persona, Sources, ZakiSnapshot } from "@/lib/sources/types";
import { between } from "@/lib/rules/pilot";
import { cairoDate } from "@/lib/rules/dates";

export const SAMPLE_SALES = "POS – sample data";

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthName = (ym: string) => `${MONTH[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

/** "Zaki certified metric, pulled 3 Dec 2026". */
export function salesLabel(s: ZakiSnapshot, what?: string): string {
  const d = cairoDate(s.pulledAt);
  return `${s.source}${what ? `, ${what}` : ""} (pulled ${Number(d.slice(8))} ${MONTH[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)})`;
}

export interface Trend {
  pct: number;
  /** "Sep–Nov 2026 vs Jun–Aug 2026", or "last 3 months" for sample data. */
  period: string;
  source: string;
}

/** Category units trend over 3 months: Zaki when connected, else the sample-data trend (steady within a month). */
export function categoryTrend(sources: Sources, category: Category, today: string): Trend {
  const row = sources.sales?.categories.find((c) => c.category === category);
  if (sources.sales && row && row.months.length >= 6) {
    const m = [...row.months].sort((a, b) => a.month.localeCompare(b.month)).slice(-6);
    const period = `${monthName(m[3].month).slice(0, 3)}–${monthName(m[5].month)} vs ${monthName(m[0].month).slice(0, 3)}–${monthName(m[2].month)}`;
    // row.metric (table names) stays in the snapshot for auditors; the screen gets plain words.
    return { pct: Math.round(row.trend3mPct * 10) / 10, period, source: salesLabel(sources.sales, "category units, seasonality included") };
  }
  return { pct: Math.round(between(`${category}:trend:${today.slice(0, 7)}`, -8, 12)), period: "last 3 months", source: SAMPLE_SALES };
}

export type ProductRate = ZakiSnapshot["products"][number];

/** A product with its sizes and decaf version combined, rated over the days it was really on sale. */
export interface MergedProduct {
  name: string;
  category: Category;
  /** Sum over its size lines (each is units ÷ stores selling ÷ days on sale). */
  unitsPerStorePerDay: number;
  storesSelling: number;
  avgPriceEgp: number;
  firstSoldDate: string | null;
  daysOnSale: number;
  variants: number;
}

/** Words that mark a size or a decaf version of the same drink, not a different product. */
const VARIANT_WORDS = new Set(["regular", "large", "small", "medium", "single", "double", "doublle", "r", "l", "s", "m", "decaf"]);
const baseName = (name: string) =>
  name
    .split(/\s+/)
    .filter((w) => !VARIANT_WORDS.has(w.toLowerCase()))
    .join(" ")
    .toLowerCase();

const dayNumber = (iso: string) => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / 86_400_000);

/** Items sold in fewer stores than this are store tests, not launches. */
export const MIN_STORES = 10;
/** Items on sale fewer days than this are too new to rate. */
export const MIN_DAYS_ON_SALE = 14;

/**
 * Products in a category from Zaki, sizes combined. A product first sold inside the window is re-rated over its
 * days on sale (Zaki's rate divides by the whole window, which understates it). Empty without Zaki.
 */
export function categoryProducts(sources: Sources, category: Category): MergedProduct[] {
  const s = sources.sales;
  if (!s) return [];
  const windowDays = dayNumber(s.period.end) - dayNumber(s.period.start) + 1;
  const groups = new Map<string, ProductRate[]>();
  for (const p of s.products) {
    if (p.category !== category || !(p.unitsPerStorePerDay > 0)) continue;
    const key = baseName(p.name);
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const out: MergedProduct[] = [];
  for (const rows of groups.values()) {
    const first = rows.map((r) => r.firstSoldDate).filter((d): d is string => !!d).sort()[0] ?? null;
    const daysOnSale = first && first > s.period.start ? dayNumber(s.period.end) - dayNumber(first) + 1 : windowDays;
    const storesSelling = Math.max(...rows.map((r) => r.storesSelling));
    if (storesSelling < MIN_STORES || daysOnSale < MIN_DAYS_ON_SALE) continue;
    const units = rows.reduce((a, r) => a + r.unitsPerStorePerDay, 0) * (windowDays / daysOnSale);
    const priced = rows.filter((r) => r.avgPriceEgp > 0);
    const weight = priced.reduce((a, r) => a + r.unitsPerStorePerDay, 0);
    out.push({
      name: rows.sort((a, b) => b.unitsPerStorePerDay - a.unitsPerStorePerDay)[0].name,
      category,
      unitsPerStorePerDay: Math.round(units * 10) / 10,
      storesSelling,
      avgPriceEgp: weight > 0 ? Math.round(priced.reduce((a, r) => a + r.avgPriceEgp * r.unitsPerStorePerDay, 0) / weight) : 0,
      firstSoldDate: first,
      daysOnSale,
      variants: rows.length,
    });
  }
  return out;
}

/** Products first sold in the 12 months before today: how a new item really does here. */
export function recentLaunches(sources: Sources, category: Category, today: string): MergedProduct[] {
  const cutoff = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
  return categoryProducts(sources, category).filter((p) => p.firstSoldDate && p.firstSoldDate >= cutoff);
}

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function percentile(xs: number[], p: number): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor((s.length - 1) * p)))];
}

/** Complaints in the category over the last 90 days (Zaki), with themes. Undefined without Zaki. */
export function categoryComplaints(sources: Sources, category: Category): { count: number; themes: string[]; source: string } | undefined {
  if (!sources.sales) return undefined;
  const rows = sources.sales.complaints.filter((c) => c.category === category);
  if (!rows.length) return undefined;
  // The category total row (no product) already includes its products; summing both would count twice.
  const total = rows.find((r) => r.productName === null);
  const counted = total ? [total] : rows;
  const themes = [...new Set(counted.flatMap((r) => r.topThemes))].slice(0, 3);
  return { count: counted.reduce((s, r) => s + r.count90d, 0), themes, source: salesLabel(sources.sales, "complaints, last 90 days") };
}

/** Trading stores the chain-wide estimates use: Zaki's count, else the sample store list. */
export function storeCount(sources: Sources, sampleStores: number): { n: number; source: string } {
  return sources.sales ? { n: sources.sales.storeCount, source: salesLabel(sources.sales, "trading branches") } : { n: sampleStores, source: "Store list – sample data" };
}

// ---------- SKUs and recipes (milestone 14) ----------

export type Sku = NonNullable<Sources["skus"]>["skus"][number];

/** "Zaki finance recipes … (prices as of 30 Nov 2026)". */
export function skuLabel(sources: Sources): string | undefined {
  const f = sources.skus;
  if (!f) return undefined;
  const d = f.priceAsOf;
  return d ? `${f.source} (prices as of ${Number(d.slice(8, 10))} ${MONTH[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)})` : f.source;
}

const wordsOf = (s: string) => s.toLowerCase().split(/[^a-z]+/).filter(Boolean);

/**
 * The SKU we already stock for a word ("pistachio" → "Pistachio Sauce"): a whole-word match in its name, preferring
 * SKUs used in this category, then in more products, then with a known cost. Undefined without the SKU snapshot.
 */
export function findSku(sources: Sources, word: string, category?: Category, exclude: string[] = []): Sku | undefined {
  const w = word.toLowerCase();
  const hits = (sources.skus?.skus ?? []).filter((s) => {
    const ws = wordsOf(s.name);
    return ws.includes(w) && !exclude.some((x) => ws.includes(x));
  });
  return hits.sort(
    (a, b) =>
      Number(!!category && b.categories.includes(category)) - Number(!!category && a.categories.includes(category)) ||
      b.usedInProducts - a.usedInProducts ||
      Number(b.costEgpPerRecipeUnit !== null) - Number(a.costEgpPerRecipeUnit !== null),
  )[0];
}

/** How much of a SKU our recipes in this category use per item (median), with how many recipes it's based on. */
export function typicalQty(sources: Sources, skuName: string, category: Category): { qty: number; unit: string; recipes: number } | undefined {
  const lines = (sources.skus?.recipes ?? [])
    .filter((r) => r.category === category)
    .flatMap((r) => r.lines.filter((l) => l.sku === skuName && l.qty > 0));
  if (!lines.length) return undefined;
  return { qty: Math.round(median(lines.map((l) => l.qty)) * 100) / 100, unit: lines[0].unit, recipes: lines.length };
}

const tokens = (s: string) => s.toLowerCase().split(/[^a-z؀-ۿ]+/).filter((w) => w.length > 2);

/** Words too general to say who an idea is for (serving style, "new", "menu"). */
const GENERIC = new Set(["new", "menu", "item", "items", "drink", "drinks", "food", "coffee", "iced", "hot", "cold", "cafe", "café", "fresh", "the", "and", "with"]);

export interface PersonaMatch {
  persona: Persona;
  why: string;
  source: string;
}

/**
 * The persona an idea is most for: keyword hits in the idea's words, plus a favourite category.
 * Needs at least one keyword hit, so a category alone never makes a match. Undefined when nobody clearly wants it
 * or the persona source isn't connected (no invented personas).
 */
export function matchPersona(sources: Sources, text: string, category: Category | undefined): PersonaMatch | undefined {
  const file = sources.personas;
  if (!file?.personas.length) return undefined;
  const words = new Set(tokens(text));
  const scored = file.personas
    .map((p) => {
      const hits = p.keywords.filter((k) => {
        const ws = k.toLowerCase().split(/\s+/).filter(Boolean);
        return ws.some((w) => !GENERIC.has(w)) && ws.every((w) => words.has(w));
      });
      const fav = category ? p.favouriteCategories.includes(category) : false;
      return { p, hits, fav, score: hits.length * 2 + (fav ? 1 : 0) };
    })
    .filter((x) => x.hits.length > 0)
    .sort((a, b) => b.score - a.score || (b.p.sharePct ?? 0) - (a.p.sharePct ?? 0));
  const best = scored[0];
  if (!best) return undefined;
  const why = `Matches ${best.hits.map((h) => `"${h}"`).join(", ")}${best.fav ? ", and it's one of their favourite categories" : ""}.`;
  return { persona: best.p, why, source: `${file.source} (as of ${file.asOf})` };
}
