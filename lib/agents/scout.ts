/**
 * Scout agent (Find stage, Level 1: draft only). Writes a card per idea in the Idea Inbox and ranks them.
 * Numbers are rule-based on sample data and carry their source; Claude (when connected) only rewrites
 * the "why now" wording. Scout never picks: the monthly Launch Council does.
 */
import type { Category, CategoryLimits, Idea, Launch, ScoutCard } from "@/lib/types";
import { marginPct } from "@/lib/rules/cost";
import { provisionalTier, SOURCE_LABEL } from "@/lib/rules/ideas";
import { CATEGORY_LABEL } from "@/lib/labels";
import { aiConnected, askClaude, describeError } from "@/lib/agents/claude";
import type { Sources } from "@/lib/sources/types";
import {
  categoryComplaints,
  categoryProducts,
  categoryTrend,
  matchPersona,
  median,
  percentile,
  recentLaunches,
  salesLabel,
  storeCount,
  type Trend,
} from "@/lib/sources";

export const SCOUT_SOURCE = "POS – sample data";
const MARGIN_SOURCE = "Recipe costs – sample data; Finance category limits";

/** Typical units per store per day for a new item in each category (sample data). */
export const TYPICAL_UNITS: Record<Category, number> = {
  hot_beverage: 28,
  cold_beverage: 24,
  food: 12,
  bakery: 20,
  dessert: 12,
};

/** Stages where a launch already competes for the same customers. */
const LIVE_STAGES: Launch["stage"][] = ["pilot", "rollout", "sustain"];

/** Words too general to say two products compete (serving style, sample-data labels). */
const STOP_WORDS = new Set([
  "a", "an", "the", "and", "with", "for", "of", "in", "our", "new", "to", "on",
  "iced", "hot", "cold", "fresh", "baked", "range", "premium", "test", "case", "winter", "summer",
]);
const words = (s: string) => s.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2 && !STOP_WORDS.has(w));

export interface ScoutContext {
  launches: Launch[];
  bands: Record<Category, CategoryLimits>;
  freeMenuSlots: number;
  today: string;
  /** Real data snapshots (Zaki, personas). Missing ones fall back to labelled sample data. */
  sources?: Sources;
  /** Stores in the sample store list, used when Zaki isn't connected. */
  sampleStoreCount?: number;
}

/** The card without its rank (ranking needs every card). */
export type UnrankedCard = Omit<ScoutCard, "rank" | "rankReasons" | "generatedAt">;

/**
 * Share of an idea's sales assumed to come from items we already sell. A look-alike on the menu takes most of it;
 * two or more live items in the category take half; one takes a quarter; otherwise a tenth.
 */
export const CANNIBALISATION_SHARE = { lookalike: 0.7, crowded: 0.5, medium: 0.25, low: 0.1 } as const;
const DAYS_PER_MONTH = 30;
const VAT = 1.14;
/** Default store count when the caller gives none (sample data). */
const SAMPLE_STORES = 20;

/** Units a new item sells per store per day: recent launches in Zaki, else the lower part of the category, else sample. */
function newItemUnits(sources: Sources, category: Category | undefined, today: string): { units: number; basis: string; source: string } {
  if (category && sources.sales) {
    const recent = recentLaunches(sources, category, today);
    if (recent.length >= 2) {
      return { units: median(recent.map((p) => p.unitsPerStorePerDay)), basis: `median of ${recent.length} items first sold in the last 12 months`, source: salesLabel(sources.sales, "product sales") };
    }
    const all = categoryProducts(sources, category);
    if (all.length >= 3) {
      return { units: percentile(all.map((p) => p.unitsPerStorePerDay), 0.4), basis: `40th percentile of ${all.length} current items (a new item rarely starts as a best seller)`, source: salesLabel(sources.sales, "product sales") };
    }
  }
  return { units: category ? TYPICAL_UNITS[category] : 15, basis: "typical new item in the category", source: SCOUT_SOURCE };
}

export function buildCard(idea: Idea, ctx: ScoutContext): UnrankedCard {
  const sources = ctx.sources ?? {};
  const category = idea.category;
  const band = category ? ctx.bands[category] : undefined;
  const tier = band ? provisionalTier(idea, band) : { tier: 3 as const, reasons: ["No category yet: treated as a possible new category"] };
  const t: Trend = category ? categoryTrend(sources, category, ctx.today) : { pct: 0, period: "last 3 months", source: SCOUT_SOURCE };
  const trend = t.pct;
  const catLabel = category ? CATEGORY_LABEL[category] : "this category";

  // Sales range: how new items in the category really sell, nudged by the trend and widened for bigger bets.
  const base = newItemUnits(sources, category, ctx.today);
  const centre = base.units * (1 + trend / 100);
  const spread = tier.tier === 3 ? 0.5 : tier.tier === 2 ? 0.35 : 0.25;
  const salesRange = {
    low: Math.max(0.1, Math.round(centre * (1 - spread) * 10) / 10),
    high: Math.max(0.1, Math.round(centre * (1 + spread) * 10) / 10),
    unit: "units per store per day",
    source: `${base.source}: ${base.basis}`,
  };

  // Margin range: what similar items on the menu make, else the category's minimum and a bit above.
  const similar = ctx.launches.filter((l) => l.category === category && l.spec.proposedPriceEgp > 0 && l.spec.ingredients.length > 0);
  const margins = similar.map((l) => marginPct(l.spec));
  const minMargin = band?.minMarginPct ?? 50;
  const marginRangePct = margins.length
    ? { low: Math.round(Math.min(...margins)), high: Math.round(Math.max(...margins)), source: `${MARGIN_SOURCE} (${margins.length} similar items)` }
    : { low: minMargin - 5, high: minMargin + 10, source: MARGIN_SOURCE };

  // Cannibalisation: items already live in the same category, and any with a similar name.
  const active = ctx.launches.filter((l) => l.category === category && l.stage !== "stopped" && l.stage !== "retired");
  const live = active.filter((l) => LIVE_STAGES.includes(l.stage));
  const ideaWords = new Set(words(idea.title));
  const lookalike = [...new Set(active.filter((l) => words(l.name).some((w) => ideaWords.has(w))).map((l) => l.name))];
  const liveNames = [...new Set(live.map((l) => l.name))];
  const level: ScoutCard["cannibalisationRisk"]["level"] = lookalike.length > 0 || live.length >= 2 ? "high" : live.length === 1 ? "medium" : "low";
  const cannibalisationRisk = {
    level,
    text:
      lookalike.length > 0
        ? `Close to ${lookalike.join(", ")}: it would mostly take their sales.`
        : live.length > 0
          ? `${live.length} new ${catLabel.toLowerCase()} item${live.length > 1 ? "s are" : " is"} already in pilot or on the menu (${liveNames.join(", ")}).`
          : `No other new ${catLabel.toLowerCase()} item is in pilot or on the menu.`,
    source: SCOUT_SOURCE,
  };

  // Gross profit per month across the chain, net of what it takes from items we already sell.
  const cats = category ? categoryProducts(sources, category) : [];
  const price =
    idea.priceEgp && idea.priceEgp > 0
      ? { egp: idea.priceEgp, from: "the submitter's price" }
      : cats.length >= 3
        ? { egp: median(cats.map((p) => p.avgPriceEgp)), from: "the category's median price" }
        : band
          ? { egp: (band.priceBandMinEgp + band.priceBandMaxEgp) / 2, from: "the middle of the price band" }
          : { egp: 100, from: "a placeholder price (no category yet)" };
  const stores = storeCount(sources, ctx.sampleStoreCount ?? SAMPLE_STORES);
  const share = lookalike.length > 0 ? CANNIBALISATION_SHARE.lookalike : level === "high" ? CANNIBALISATION_SHARE.crowded : CANNIBALISATION_SHARE[level];
  const gpAt = (units: number, marginPctV: number) =>
    Math.round((units * stores.n * DAYS_PER_MONTH * (price.egp / VAT) * (marginPctV / 100) * (1 - share)) / 100) * 100;
  const midUnits = (salesRange.low + salesRange.high) / 2;
  const midMargin = (marginRangePct.low + marginRangePct.high) / 2;
  // No category means no comparable sales: no gross-profit estimate rather than an invented one.
  const grossProfit = category
    ? {
        lowEgp: gpAt(salesRange.low, marginRangePct.low),
        highEgp: gpAt(salesRange.high, marginRangePct.high),
        midEgp: gpAt(midUnits, midMargin),
        method: `${midUnits.toFixed(1)} units × ${stores.n} stores × ${DAYS_PER_MONTH} days × EGP ${Math.round(price.egp / VAT)} net of VAT (${price.from}) × ${Math.round(midMargin)}% margin, less ${Math.round(share * 100)}% taken from items we already sell`,
        source: `${salesRange.source}; ${stores.source}; ${marginRangePct.source}`,
      }
    : undefined;

  const match = matchPersona(sources, `${idea.title} ${idea.evidence}`, category);
  const persona = match ? { id: match.persona.id, name: match.persona.name, why: match.why, source: match.source } : undefined;
  const complaints = category ? categoryComplaints(sources, category) : undefined;

  const evidence: ScoutCard["evidence"] = [
    { text: `${SOURCE_LABEL[idea.source]}: ${idea.evidence}`, source: idea.kind === "portfolio_prompt" ? "Portfolio prompt (system)" : "Submitted with the idea" },
  ];
  if (category) evidence.push({ text: `${catLabel} sales ${trend >= 0 ? "up" : "down"} ${Math.abs(trend)}% (${t.period})`, source: t.source });
  if (persona) evidence.push({ text: `Most for ${persona.name}: ${persona.why}`, source: persona.source });
  if (complaints) evidence.push({ text: `${complaints.count} ${catLabel.toLowerCase()} complaints in the last 90 days${complaints.themes.length ? `, mostly ${complaints.themes.join(", ")}` : ""}: a gap this idea could fill, or a risk it repeats`, source: complaints.source });
  evidence.push({ text: `${ctx.freeMenuSlots} free menu slot${ctx.freeMenuSlots === 1 ? "" : "s"} this quarter`, source: "Quarter rules (menu slots)" });

  const caseAgainst: string[] = [];
  if (level !== "low") caseAgainst.push(`Cannibalisation (${level}): ${cannibalisationRisk.text} The gross profit already takes off ${Math.round(share * 100)}% for this.`);
  if (trend < 0) caseAgainst.push(`${catLabel} sales are falling (${trend}%, ${t.period}).`);
  if (tier.tier === 3) caseAgainst.push(`A bigger bet: ${tier.reasons[0].toLowerCase()}. It needs the CEO and costs more to test.`);
  if (tier.tier === 2) caseAgainst.push("A new ingredient or supplier: Quality and Supply Chain add time before Spec lock.");
  if (ctx.freeMenuSlots <= 0) caseAgainst.push("No menu slot is free this quarter: something has to come off for it to go on (one in, one out).");
  if (idea.evidence.trim().length < 40) caseAgainst.push("Thin evidence so far: one line from the submitter.");
  if (!grossProfit) caseAgainst.push("No category yet, so Scout can't estimate the gross profit: it ranks last until the council sets one.");
  if (sources.personas && !persona) caseAgainst.push("No persona clearly asks for it: who is it for?");
  if (!sources.sales) caseAgainst.push("The sales numbers are sample data until Zaki is connected: treat the gross profit as a rough guide.");
  if (caseAgainst.length === 0) caseAgainst.push("Little stands against it on this data. The council should still ask what it replaces.");

  // Score for the ranking: thousand EGP of net gross profit per month (the outcome the CEO set for Scout).
  const score = grossProfit ? Math.round(grossProfit.midEgp / 1000) : 0;

  const whyNow =
    idea.kind === "portfolio_prompt"
      ? `The portfolio raised this: ${idea.evidence}`
      : `${SOURCE_LABEL[idea.source]} points to it, and ${catLabel.toLowerCase()} sales are ${trend >= 0 ? `up ${trend}%` : `down ${Math.abs(trend)}%`} (${t.period}).${persona ? ` Most for ${persona.name}.` : ""}`;

  return {
    whyNow,
    evidence,
    provisionalTier: tier.tier,
    provisionalTierReasons: tier.reasons,
    salesRange,
    marginRangePct,
    caseAgainst,
    cannibalisationRisk,
    grossProfit,
    persona,
    score,
    preparedBy: "agent:scout",
    source: "template",
  };
}

/** Rank by score, highest first, with the reasons behind each place. */
export function rankCards<T extends { id: string; card: UnrankedCard }>(items: T[]): (T & { rank: number; rankReasons: string[] })[] {
  const sorted = [...items].sort((a, b) => b.card.score - a.card.score || a.id.localeCompare(b.id));
  return sorted.map((it, i) => {
    const c = it.card;
    const gp = (x: UnrankedCard) => (x.grossProfit ? `about EGP ${x.score.toLocaleString("en-US")}k a month` : "no gross-profit estimate");
    const reasons = [c.grossProfit ? `Gross profit ${gp(c)} (net of cannibalisation)` : "No gross-profit estimate (no category yet)"];
    if (c.evidence[1]) reasons.push(c.evidence[1].text);
    reasons.push(`Cannibalisation ${c.cannibalisationRisk.level}`);
    reasons.push(`Provisional Tier ${c.provisionalTier}`);
    if (i > 0) reasons.push(`Below ${sorted[i - 1].id} (${gp(sorted[i - 1].card)})`);
    return { ...it, rank: i + 1, rankReasons: reasons };
  });
}

/** When Claude is connected it rewrites the "why now" in plain words. Numbers stay as computed. */
export async function polishWhyNow(idea: Idea, card: UnrankedCard): Promise<Pick<ScoutCard, "whyNow" | "source" | "model" | "fallbackReason">> {
  if (!aiConnected()) return { whyNow: card.whyNow, source: "template", fallbackReason: "AI not connected" };
  try {
    const { text, model } = await askClaude(
      "You are the Scout agent for Cilantro, a café chain in Egypt. Write one or two plain sentences on why this product idea matters now. Use only the facts given. Don't invent numbers. Don't recommend picking it: the council decides.",
      [`Idea: ${idea.title}`, `Draft: ${card.whyNow}`, ...card.evidence.map((e) => `Evidence (${e.source}): ${e.text}`)].join("\n"),
    );
    return { whyNow: text.slice(0, 400), source: "ai", model };
  } catch (e) {
    return { whyNow: card.whyNow, source: "template", fallbackReason: describeError(e) };
  }
}
