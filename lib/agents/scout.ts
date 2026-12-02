/**
 * Scout agent (Find stage, Level 1: draft only). Writes a card per idea in the Idea Inbox and ranks them.
 * Numbers are rule-based on sample data and carry their source; Claude (when connected) only rewrites
 * the "why now" wording. Scout never picks: the monthly Launch Council does.
 */
import type { Category, CategoryLimits, Idea, Launch, ScoutCard } from "@/lib/types";
import { between } from "@/lib/rules/pilot";
import { marginPct } from "@/lib/rules/cost";
import { councilMonthOf, provisionalTier, SOURCE_LABEL } from "@/lib/rules/ideas";
import { CATEGORY_LABEL } from "@/lib/labels";
import { aiConnected, askClaude, describeError } from "@/lib/agents/claude";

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

/** Category sales trend over the last 3 months, % (sample data, steady within a month). */
export function categoryTrendPct(category: Category, today: string): number {
  return Math.round(between(`${category}:trend:${councilMonthOf(today)}`, -8, 12));
}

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
}

/** The card without its rank (ranking needs every card). */
export type UnrankedCard = Omit<ScoutCard, "rank" | "rankReasons" | "generatedAt">;

export function buildCard(idea: Idea, ctx: ScoutContext): UnrankedCard {
  const category = idea.category;
  const band = category ? ctx.bands[category] : undefined;
  const tier = band ? provisionalTier(idea, band) : { tier: 3 as const, reasons: ["No category yet: treated as a possible new category"] };
  const trend = category ? categoryTrendPct(category, ctx.today) : 0;
  const catLabel = category ? CATEGORY_LABEL[category] : "this category";

  // Sales range: the category's typical new item, nudged by the trend and widened for bigger bets.
  const typical = category ? TYPICAL_UNITS[category] : 15;
  const centre = typical * (1 + trend / 100);
  const spread = tier.tier === 3 ? 0.5 : tier.tier === 2 ? 0.35 : 0.25;
  const salesRange = {
    low: Math.max(1, Math.round(centre * (1 - spread))),
    high: Math.round(centre * (1 + spread)),
    unit: "units per store per day",
    source: SCOUT_SOURCE,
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

  const evidence: ScoutCard["evidence"] = [
    { text: `${SOURCE_LABEL[idea.source]}: ${idea.evidence}`, source: idea.kind === "portfolio_prompt" ? "Portfolio prompt (system)" : "Submitted with the idea" },
  ];
  if (category) evidence.push({ text: `${catLabel} sales ${trend >= 0 ? "up" : "down"} ${Math.abs(trend)}% over the last 3 months`, source: SCOUT_SOURCE });
  evidence.push({ text: `${ctx.freeMenuSlots} free menu slot${ctx.freeMenuSlots === 1 ? "" : "s"} this quarter`, source: "Quarter rules (menu slots)" });

  const caseAgainst: string[] = [];
  if (level !== "low") caseAgainst.push(`Cannibalisation (${level}): ${cannibalisationRisk.text}`);
  if (trend < 0) caseAgainst.push(`${catLabel} sales are falling (${trend}% over 3 months).`);
  if (tier.tier === 3) caseAgainst.push(`A bigger bet: ${tier.reasons[0].toLowerCase()}. It needs the CEO and costs more to test.`);
  if (tier.tier === 2) caseAgainst.push("A new ingredient or supplier: Quality and Supply Chain add time before Spec lock.");
  if (ctx.freeMenuSlots <= 0) caseAgainst.push("No menu slot is free this quarter: something has to come off for it to go on (one in, one out).");
  if (idea.evidence.trim().length < 40) caseAgainst.push("Thin evidence so far: one line from the submitter.");
  if (caseAgainst.length === 0) caseAgainst.push("Little stands against it on the sample data. The council should still ask what it replaces.");

  // Score for the ranking: demand signal and room on the menu, minus overlap and risk.
  const sourceWeight: Record<Idea["source"], number> = {
    sales_data: 12,
    customer_feedback: 10,
    seasonal_calendar: 8,
    portfolio_gap: 8,
    store_staff: 6,
    competitor: 5,
    supplier: 4,
  };
  const score = Math.round(
    50 + trend * 1.5 + sourceWeight[idea.source] + (ctx.freeMenuSlots > 0 ? 5 : -10) -
      (level === "high" ? 20 : level === "medium" ? 8 : 0) - (tier.tier === 3 ? 6 : tier.tier === 2 ? 2 : 0) +
      (idea.status === "carried_over" ? 3 : 0),
  );

  const whyNow =
    idea.kind === "portfolio_prompt"
      ? `The portfolio raised this: ${idea.evidence}`
      : `${SOURCE_LABEL[idea.source]} points to it, and ${catLabel.toLowerCase()} sales are ${trend >= 0 ? `up ${trend}%` : `down ${Math.abs(trend)}%`} over the last 3 months.`;

  return {
    whyNow,
    evidence,
    provisionalTier: tier.tier,
    provisionalTierReasons: tier.reasons,
    salesRange,
    marginRangePct,
    caseAgainst,
    cannibalisationRisk,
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
    const reasons = [`Score ${c.score}`];
    if (c.evidence[1]) reasons.push(c.evidence[1].text);
    reasons.push(`Cannibalisation ${c.cannibalisationRisk.level}`);
    reasons.push(`Provisional Tier ${c.provisionalTier}`);
    if (i > 0) reasons.push(`Below ${sorted[i - 1].id} (score ${sorted[i - 1].card.score})`);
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
