/**
 * Pilot Readout agent, memo part (autonomy level 1: draft only). Writes the Gate 3 memo:
 * result vs the LOCKED thresholds, a recommendation, the strongest case against it (integrity rule 6),
 * a rollout and stock plan, and the data sources (rule 7). It never decides; the council does.
 * With ANTHROPIC_API_KEY set, Claude rewrites the template; the memo is rejected (template used) if
 * Claude drops the case against or changes the recommendation.
 */
import type { Launch, Store } from "@/lib/types";
import { METRIC_LABEL } from "@/lib/labels";
import { aiConnected, askClaude, describeError } from "@/lib/agents/claude";
import { CASE_AGAINST_HEADING, rolloutPlan, type Readout, type ThresholdResult } from "@/lib/rules/pilot";

/** Launch stock cover set by Supply Chain. */
export const STOCK_COVER_DAYS = 60;

export interface MemoDraft {
  content: string;
  source: "ai" | "template";
  model?: string;
  fallbackReason?: string;
}

const op = (o: ">=" | "<=") => (o === ">=" ? "at least" : "at most");

function line(r: ThresholdResult) {
  return `- **${METRIC_LABEL[r.metric]}**: ${r.actual} against ${op(r.operator)} ${r.value} → **${r.ok ? "Met" : "Missed"}**`;
}

function spread(readout: Readout) {
  const gaps = readout.series.map((p) => Math.round((p.testIndex - p.controlIndex) * 10) / 10);
  return gaps.length ? { min: Math.min(...gaps), max: Math.max(...gaps) } : { min: 0, max: 0 };
}

function trend(readout: Readout) {
  const s = readout.series;
  if (s.length < 6) return undefined;
  const avg = (xs: number[]) => Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;
  return { first: avg(s.slice(0, 3).map((p) => p.unitsPerStore)), last: avg(s.slice(-3).map((p) => p.unitsPerStore)) };
}

/** The strongest evidence for the opposite of the recommendation. Never empty. */
export function caseAgainst(launch: Launch, readout: Readout): string[] {
  const out: string[] = [];
  const met = readout.results.filter((r) => r.ok).sort((a, b) => b.gapPct - a.gapPct);
  const missed = readout.results.filter((r) => !r.ok).sort((a, b) => a.gapPct - b.gapPct);
  const closest = [...readout.results].filter((r) => r.ok).sort((a, b) => a.gapPct - b.gapPct)[0];
  const sp = spread(readout);
  const tr = trend(readout);
  const testStores = launch.pilotDesign?.testStoreIds.length ?? 0;

  if (readout.recommendation === "scale") {
    if (closest) {
      out.push(
        `${METRIC_LABEL[closest.metric]} is the closest to its bar: ${closest.actual} against ${closest.value}${closest.gapPct < 20 ? `, only ${closest.gapPct}% above it` : ""}.`,
      );
    }
    out.push(`Day to day, the gap between test and control stores ranged from ${sp.min} to ${sp.max} points. ${sp.min < 0 ? "On some days the test stores did worse than control." : ""}`.trim());
    out.push(`Only ${testStores} test stores. A result this size can shift when it meets every area.`);
    if (tr && tr.last < tr.first) out.push(`Sales are fading: ${tr.first} units per store per day in the first 3 days, ${tr.last} in the last 3.`);
    if (!readout.complete) out.push(`This is an early call on day ${readout.daysRun} of ${readout.durationDays}.`);
  } else if (readout.recommendation === "stop") {
    if (met[0]) out.push(`${METRIC_LABEL[met[0].metric]} met its bar (${met[0].actual} vs ${met[0].value}).`);
    if (tr && tr.last > tr.first) out.push(`Sales are still climbing: ${tr.first} units per store per day in the first 3 days, ${tr.last} in the last 3. A longer pilot might clear the bar.`);
    if (sp.max > 0) out.push(`On its best day the test stores beat control by ${sp.max} points of range sales.`);
    out.push(`A recipe, price or placement change (Iterate) costs less than starting a new product from zero.`);
  } else {
    if (met.length) out.push(`For scaling now: ${met.map((r) => `${METRIC_LABEL[r.metric]} met (${r.actual})`).join("; ")}.`);
    if (missed[0]) out.push(`For stopping: ${METRIC_LABEL[missed[0].metric]} missed by ${Math.abs(missed[0].gapPct)}% (${missed[0].actual} vs ${missed[0].value}).`);
    if (tr) out.push(`Trend: ${tr.first} units per store per day in the first 3 days, ${tr.last} in the last 3.`);
  }
  if (out.length === 0) out.push("No strong evidence against was found in the data. The council should still challenge the result.");
  return out;
}

export function templateMemo(launch: Launch, readout: Readout, stores: Store[], lockedAt?: string): string {
  const pd = launch.pilotDesign;
  const rec = readout.recommendation.toUpperCase();
  const stop = readout.stop;
  const plan = rolloutPlan(stores, readout.metrics);
  const order = launch.spec.ingredients;
  const cover = readout.stockCoverDays ?? STOCK_COVER_DAYS;
  const coverUnits = Math.round(readout.metrics.units_per_store_day * stores.length * cover);

  const next =
    readout.recommendation === "scale"
      ? [
          `## Rollout and Stock Plan`,
          `- One area a week, areas 1 → 5. Ops Excellence confirms each area before the next.`,
          ...plan.map((p) => `- Week ${p.week}: area ${p.area}, ${p.stores} stores, about ${p.weeklyUnits} units a week`),
          `- Launch stock for ${cover} days' cover: about **${coverUnits} units** (${readout.metrics.units_per_store_day} per store per day × ${stores.length} stores). Supply Chain approves the order.`,
          ...(order.length
            ? [`- Stock per 100 units: ${order.map((i) => `${Math.round(i.qty * 100 * 100) / 100} ${i.unit} ${i.name}`).join(", ")}`]
            : []),
        ]
      : readout.recommendation === "iterate"
        ? [
            `## What to Change Before a Second Pilot`,
            ...readout.conditions.filter((c) => !c.ok).map((c) => `- ${c.label}: now ${c.detail}. [Launch Owner to propose how]`),
            `- The record goes back to Design. The pilot targets stay locked unless the CEO changes them.`,
          ]
        : [`## Closing the Pilot`, `- Take the item off the tills in the pilot stores and stop supply orders.`, `- Keep the learnings in the record for the next idea.`];

  const risks = [
    `## Risks`,
    ...(readout.complete ? [] : [`- Early call: only ${readout.daysRun} of ${readout.durationDays} days of data.`]),
    `- ${launch.pilotDesign?.testStoreIds.length ?? 0} test stores; other areas may behave differently.`,
    ...(launch.spec.ingredients.some((i) => i.supplierIsNew) ? [`- A new supplier must keep up with chain-wide volumes.`] : []),
    ...(launch.spec.shelfLifeHours > 0 ? [`- Shelf life ${launch.spec.shelfLifeHours} hours: waste rises if demand drops.`] : []),
    `- Food safety stays with Quality: any safety issue forces Stop, whatever these numbers say.`,
  ];

  return [
    `## Result Against the Locked Thresholds`,
    `- Pilot day **${readout.daysRun} of ${readout.durationDays}**${readout.complete ? "" : " (early call)"}`,
    ...readout.results.map(line),
    stop.understood
      ? `- Stop rule ("${pd?.stopRule}"): ${stop.triggered ? `**fired on day ${stop.triggeredOnDay}**` : `not triggered (longest run ${stop.longestRun} days)`}`
      : `- Stop rule ("${pd?.stopRule}"): written in words the agent can't check. The Experiment Lead confirms it.`,
    ``,
    `## Scale Conditions (Computed by Code)`,
    ...readout.conditions.map((c) => `- ${c.label}: ${c.detail} → **${c.ok ? "Yes" : "No"}**`),
    ``,
    `## Recommendation: ${rec}`,
    `- ${readout.why}`,
    `- Computed by code from the conditions above, not by the AI. This is a draft. The council decides at Gate 3.`,
    ``,
    CASE_AGAINST_HEADING,
    ...caseAgainst(launch, readout).map((c) => `- ${c}`),
    ``,
    ...risks,
    ``,
    ...next,
    ``,
    `## Data Sources`,
    `- Sales, transactions and complaints: ${readout.source}, days 1–${readout.daysRun}, test stores ${pd?.testStoreIds.join(", ")}, control stores ${pd?.controlStoreIds.join(", ")}`,
    `- Uplift is net growth across the whole category range against control stores, so it counts cannibalisation.`,
    `- Thresholds and stop rule: locked at Gate 1${lockedAt ? ` on ${lockedAt.slice(0, 10)}` : ""}.`,
  ].join("\n");
}

const SYSTEM = `You are the Pilot Readout agent for Cilantro, a café chain in Egypt. You write the Gate 3 decision memo for the Launch Council from a pilot readout.

Rules:
- Keep every number exactly as given. Never invent data. Money is EGP.
- Keep the recommendation exactly as given. You draft; the council decides. Never say the launch is approved or decided.
- Keep a section headed exactly "## The Case Against" with the strongest evidence for the opposite of the recommendation. Make it honest and specific, not a token line.
- Plain business language. Short lines. Output only the memo, in this markdown: "## " section headings in Title Case, "- " bullets, **bold** for key values. No tables, no code blocks, no top-level title.
- Keep the sections of the starting draft. Aim for under 350 words.`;

export async function draftMemo(launch: Launch, readout: Readout, stores: Store[]): Promise<MemoDraft> {
  const starter = templateMemo(launch, readout, stores, launch.lockedAt);
  if (!aiConnected()) return { content: starter, source: "template", fallbackReason: "AI not connected" };
  try {
    const prompt = [
      `Product: ${launch.name} (${launch.id}), tier ${launch.tier}, price ${launch.spec.proposedPriceEgp} EGP.`,
      `Recommendation (keep it): ${readout.recommendation.toUpperCase()}`,
      ``,
      `<readout>`,
      JSON.stringify({ ...readout, series: readout.series }, null, 2),
      `</readout>`,
      ``,
      `<starting_draft>`,
      starter,
      `</starting_draft>`,
    ].join("\n");
    const { text, model } = await askClaude(SYSTEM, prompt);
    // Integrity rule 6, enforced in code: no case against, or a changed recommendation, means we don't use it.
    if (!text.includes(CASE_AGAINST_HEADING)) throw new Error("Claude's memo had no case against");
    if (!text.toUpperCase().includes(`RECOMMENDATION: ${readout.recommendation.toUpperCase()}`)) {
      throw new Error("Claude's memo changed the recommendation");
    }
    return { content: text, source: "ai", model };
  } catch (e) {
    return { content: starter, source: "template", fallbackReason: describeError(e) };
  }
}
