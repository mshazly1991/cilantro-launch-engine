/**
 * Brief agent (autonomy level 1: draft only). Turns a locked Launch Record into one pack per team.
 * Server-only. With ANTHROPIC_API_KEY set it asks Claude to write each pack; without it (or if the
 * call fails) it returns a clearly labelled template draft, so the demo always works.
 * It never approves anything, never sets the final price and never changes the record.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { Launch, PackTeam, Store } from "@/lib/types";
import { bomCostEgp } from "@/lib/rules/cost";
import { CATEGORY_LABEL, METRIC_LABEL } from "@/lib/labels";
import { PACK_TEAM_LABEL, PACK_TITLE } from "@/lib/rules/packs";

export interface BriefFacts {
  launch: Launch;
  stores: Store[];
  ownerName: string;
}

export interface PackDraft {
  content: string;
  source: "ai" | "template";
  model?: string;
  /** Why the agent fell back to the template, for the audit log. */
  fallbackReason?: string;
}

/** Extra stock on the first pilot order, as a share of the forecast. */
export const ORDER_BUFFER = 0.1;

const round = (n: number, dp = 2) => Math.round(n * 10 ** dp) / 10 ** dp;
const egp = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })} EGP`;

function storeNames(facts: BriefFacts, ids: string[]): string {
  if (ids.length === 0) return "none yet";
  return ids
    .map((id) => {
      const s = facts.stores.find((x) => x.id === id);
      return s ? `${s.name} (${id}, area ${s.area})` : id;
    })
    .join(", ");
}

function pilotDays(l: Launch) {
  return l.pilotDesign?.durationDays ?? 14;
}

function testStoreCount(l: Launch) {
  return l.pilotDesign?.testStoreIds.length ?? 0;
}

/** Units sold over the whole pilot, from the forecast in the record. */
export function pilotUnits(l: Launch): number {
  return l.spec.forecastUnitsPerStorePerDay * testStoreCount(l) * pilotDays(l);
}

export interface OrderLine {
  ingredient: string;
  supplier: string;
  newSupplier: boolean;
  qty: number;
  unit: string;
  costEgp: number;
}

/** First pilot order: recipe quantity × forecast × test stores × days, plus a buffer. */
export function firstPilotOrder(l: Launch): OrderLine[] {
  const units = pilotUnits(l) * (1 + ORDER_BUFFER);
  return l.spec.ingredients.map((i) => ({
    ingredient: i.name,
    supplier: i.supplier,
    newSupplier: i.supplierIsNew,
    qty: round(i.qty * units),
    unit: i.unit,
    costEgp: round(i.qty * units * i.unitCostEgp),
  }));
}

// ---------- templates (deterministic, no AI) ----------

function marcomTemplate(f: BriefFacts): string {
  const l = f.launch;
  const pd = l.pilotDesign;
  return [
    `## What It Is`,
    `${l.name}: ${l.spec.description || "[Launch Owner to add a description]"}`,
    `- Category: ${CATEGORY_LABEL[l.category]}`,
    `- Price on the record: **${egp(l.spec.proposedPriceEgp)}** (set by people, not by this agent)`,
    ``,
    `## Key Message`,
    `- New at Cilantro: ${l.name}. [Marcom to sharpen the line]`,
    ``,
    `## Menu Copy`,
    `- English: **${l.name}**. ${l.spec.description}`,
    `- Arabic: جديد في سيلانترو: ${l.name}. [Marcom to write the full Arabic copy]`,
    ``,
    `## Image Brief`,
    `- One hero shot of ${l.name} on a cream background, natural light.`,
    `- Show the key ingredients: ${l.spec.ingredients.slice(0, 3).map((i) => i.name).join(", ") || "[from the recipe]"}.`,
    ``,
    `## Where and When`,
    `- Pilot stores only: ${storeNames(f, pd?.testStoreIds ?? [])}`,
    `- Runs ${pilotDays(l)} days from go-live. No mass media during the pilot, so the result stays clean.`,
    ``,
    `## Check Before Publishing`,
    `- No health or allergen claims unless Quality confirms them.`,
  ].join("\n");
}

function trainingTemplate(f: BriefFacts): string {
  const l = f.launch;
  return [
    `## Build Steps`,
    ...l.spec.ingredients.map((i, n) => `${n + 1}. Add ${i.qty} ${i.unit} ${i.name}.`),
    `${l.spec.ingredients.length + 1}. Check against the standards below before serving.`,
    ``,
    `## Standards to Hit`,
    ...l.spec.standards.map((s) => `- **${s.attribute}**: ${s.target} ${s.unit} ± ${s.tolerance}`),
    `- Shelf life: ${l.spec.shelfLifeHours} hours. Discard after that.`,
    ``,
    `## Equipment`,
    ...(l.spec.equipment.length ? l.spec.equipment.map((e) => `- ${e.name}${e.isNew ? " (new: hands-on training needed)" : ""}`) : ["- No special equipment"]),
    ``,
    `## 60-Second Crew Script`,
    `- "This is ${l.name}. Here is how we build it, here is what good looks like, and here is when we throw it away." [Training to film]`,
    ``,
    `## Selling Line`,
    `- "Have you tried our new ${l.name}?" [Training to refine with Marcom]`,
    ``,
    `## Who`,
    `- Crew in the pilot stores: ${storeNames(f, l.pilotDesign?.testStoreIds ?? [])}`,
  ].join("\n");
}

function itTemplate(f: BriefFacts): string {
  const l = f.launch;
  return [
    `## Item`,
    `- Name: **${l.name}**`,
    `- Suggested code: NEW-${l.id} [IT to assign the real code]`,
    `- Category: ${CATEGORY_LABEL[l.category]}`,
    `- Price: ${egp(l.spec.proposedPriceEgp)}`,
    `- Cost per unit (recipe): ${egp(bomCostEgp(l.spec))}`,
    ``,
    `## Recipe Lines for the ERP`,
    ...l.spec.ingredients.map((i) => `- ${i.name}: ${i.qty} ${i.unit} at ${egp(i.unitCostEgp)} per ${i.unit} (${i.supplier})`),
    ``,
    `## Activation`,
    `- Turn on in the pilot stores only: ${storeNames(f, l.pilotDesign?.testStoreIds ?? [])}`,
    `- Do not turn on in the control stores: ${storeNames(f, l.pilotDesign?.controlStoreIds ?? [])}`,
    `- Start on the go-live date; review after ${pilotDays(l)} days.`,
    `- In-store tills only for the pilot. Delivery apps wait for the scale decision.`,
  ].join("\n");
}

function qualityTemplate(f: BriefFacts): string {
  const l = f.launch;
  const newIngredients = l.spec.ingredients.filter((i) => i.isNew);
  const newSuppliers = l.spec.ingredients.filter((i) => i.supplierIsNew);
  const complaints = l.pilotDesign?.thresholds.find((t) => t.metric === "complaints_per_1000");
  return [
    `## Store Inspection Checklist`,
    ...l.spec.standards.map((s) => `- [ ] ${s.attribute} is ${s.target} ${s.unit} ± ${s.tolerance}`),
    `- [ ] Items older than ${l.spec.shelfLifeHours} hours are thrown away`,
    `- [ ] Build follows the Training card`,
    ``,
    `## New Ingredients and Suppliers to Check`,
    ...(newIngredients.length ? newIngredients.map((i) => `- New ingredient: ${i.name}`) : ["- No new ingredients"]),
    ...(newSuppliers.length ? newSuppliers.map((i) => `- New supplier: ${i.supplier} (${i.name}). Site audit before the first delivery.`) : ["- No new suppliers"]),
    ``,
    `## Allergens`,
    `- [Quality to confirm the allergen list for ${l.name}]`,
    ``,
    `## During the Pilot`,
    complaints
      ? `- Complaint limit (locked at Spec lock): ${METRIC_LABEL[complaints.metric]} ${complaints.operator} ${complaints.value}`
      : `- No complaint limit in the pilot design. [Quality to note any concern]`,
  ].join("\n");
}

function supplyTemplate(f: BriefFacts): string {
  const l = f.launch;
  const order = firstPilotOrder(l);
  const total = round(order.reduce((s, o) => s + o.costEgp, 0));
  return [
    `## How the Order Is Sized`,
    `- Forecast ${l.spec.forecastUnitsPerStorePerDay} units per store per day × ${testStoreCount(l)} pilot stores × ${pilotDays(l)} days = ${pilotUnits(l)} units, plus ${ORDER_BUFFER * 100}% buffer.`,
    ``,
    `## First Pilot Order`,
    ...order.map((o) => `- **${o.ingredient}**: ${o.qty} ${o.unit} from ${o.supplier}${o.newSupplier ? " (new supplier)" : ""}, about ${egp(o.costEgp)}`),
    `- Estimated total: **${egp(total)}**`,
    ``,
    `## Delivery`,
    `- Deliver to the pilot stores before go-live: ${storeNames(f, l.pilotDesign?.testStoreIds ?? [])}`,
    `- Nothing goes to the control stores.`,
    ...(order.some((o) => o.newSupplier) ? [`- New suppliers deliver only after Quality's site audit.`] : []),
  ].join("\n");
}

export function templatePack(team: PackTeam, facts: BriefFacts): string {
  switch (team) {
    case "marcom":
      return marcomTemplate(facts);
    case "training":
      return trainingTemplate(facts);
    case "it_erp":
      return itTemplate(facts);
    case "quality":
      return qualityTemplate(facts);
    case "supply":
      return supplyTemplate(facts);
  }
}

// ---------- Claude ----------

export const DEFAULT_MODEL = "claude-opus-5-5";

/** Models that accept the server-side refusal fallback. */
const FALLBACK_MODELS = ["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"];

export function aiConnected(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export function briefModel(): string {
  return process.env.ANTHROPIC_MODEL || DEFAULT_MODEL;
}

const SYSTEM = `You are the Brief agent for Cilantro, a café chain in Egypt. You turn a locked Launch Record into a short working pack for one team, so the team can approve it in one step before the pilot goes live.

Rules:
- Use only facts in the Launch Record and the starting draft. Never invent numbers, suppliers, allergens or claims. Where something is missing, write "[To confirm: ...]" and name who confirms it.
- Keep every number exactly as given. Money is EGP.
- Never set or suggest a different price. Never approve anything or say the launch is approved. Never make food-safety claims; Quality decides those.
- Plain business language for café teams. Short lines. No jargon, no emojis, no marketing fluff outside the copy itself.
- Output only the pack, in this simple markdown: "## " section headings in Title Case, "- " bullets, "1. " numbered steps, "- [ ] " checklist items, **bold** for key values. No tables, no code blocks, no top-level title.
- Keep the sections of the starting draft. Improve the wording and fill the gaps you can fill from the record. Aim for under 300 words.`;

const TEAM_BRIEF: Record<PackTeam, string> = {
  marcom: "Marcom pack: product description, one key message, menu copy in English and in Egyptian Arabic, an image brief, where and when it runs.",
  training: "Training pack: build steps from the recipe, the standards to hit, a 60-second crew script, and a one-line selling script.",
  it_erp: "IT and ERP pack: the item coding sheet (name, category, price, recipe lines with costs, which stores to activate and which to leave off).",
  quality: "Quality pack: a store inspection checklist from the measurable standards, new ingredients and suppliers to audit, and what to watch during the pilot.",
  supply: "Supply Chain pack: the first pilot order per ingredient, how it was sized, and delivery to the pilot stores only. Keep the computed quantities and costs exactly.",
};

function recordForPrompt(f: BriefFacts) {
  const l = f.launch;
  return {
    id: l.id,
    name: l.name,
    category: CATEGORY_LABEL[l.category],
    tier: l.tier,
    owner: f.ownerName,
    recordVersion: l.version,
    spec: { ...l.spec, costPerUnitEgp: bomCostEgp(l.spec) },
    pilot: l.pilotDesign && {
      testStores: storeNames(f, l.pilotDesign.testStoreIds),
      controlStores: storeNames(f, l.pilotDesign.controlStoreIds),
      durationDays: l.pilotDesign.durationDays,
      thresholds: l.pilotDesign.thresholds.map((t) => `${METRIC_LABEL[t.metric]} ${t.operator} ${t.value}`),
      stopRule: l.pilotDesign.stopRule,
    },
  };
}

async function claudePack(team: PackTeam, facts: BriefFacts, starter: string, note?: string): Promise<{ text: string; model: string }> {
  const client = new Anthropic({ timeout: 90_000, maxRetries: 1 });
  const model = briefModel();
  const prompt = [
    `Team: ${PACK_TEAM_LABEL[team]} (${PACK_TITLE[team]})`,
    TEAM_BRIEF[team],
    ``,
    `<launch_record>`,
    JSON.stringify(recordForPrompt(facts), null, 2),
    `</launch_record>`,
    ``,
    `<starting_draft>`,
    starter,
    `</starting_draft>`,
    ...(note ? [``, `The team asked for these changes to the last draft. Apply them if the record supports them:`, `<change_request>`, note, `</change_request>`] : []),
  ].join("\n");

  const useFallback = FALLBACK_MODELS.includes(model);
  const response = await client.beta.messages.create({
    model,
    max_tokens: 8000,
    output_config: { effort: "medium" },
    system: SYSTEM,
    messages: [{ role: "user", content: prompt }],
    ...(useFallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
  });

  if (response.stop_reason === "refusal") throw new Error("Claude declined to draft this pack");
  if (response.stop_reason === "max_tokens") throw new Error("Claude's draft was cut off");
  const text = response.content
    .filter((b) => b.type === "text")
    .map((b) => (b as { text: string }).text)
    .join("\n")
    .trim();
  if (!text) throw new Error("Claude returned an empty draft");
  return { text, model: response.model };
}

/** Draft one team's pack. Always returns something usable; falls back to the template on any error. */
export async function draftPack(team: PackTeam, facts: BriefFacts, note?: string): Promise<PackDraft> {
  const starter = templatePack(team, facts);
  if (!aiConnected()) return { content: starter, source: "template", fallbackReason: "AI not connected" };
  try {
    const { text, model } = await claudePack(team, facts, starter, note);
    return { content: text, source: "ai", model };
  } catch (e) {
    const why = e instanceof Anthropic.APIError ? `Claude API error ${e.status ?? ""}`.trim() : e instanceof Error ? e.message : "Unknown error";
    return { content: starter, source: "template", fallbackReason: why };
  }
}
