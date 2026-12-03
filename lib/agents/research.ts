/**
 * Web research for the agents (milestone 13). Claude searches the web and answers with citations; only cited
 * sentences become findings, each with its link and date (integrity rule 7). Runs on request, never on its own,
 * and its cost is logged with the audit event. Without Claude there is no research: findings are never invented.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { Category, Idea, Launch, ResearchFinding } from "@/lib/types";
import type { TokenUsage } from "@/lib/rules/aiCost";
import { agentModel, describeError } from "@/lib/agents/claude";
import { CATEGORY_LABEL } from "@/lib/labels";

/** At most this many searches per run (USD 0.01 each). */
export const MAX_SEARCHES = 5;
/** Thinking and answer together, per request. */
export const RESEARCH_MAX_TOKENS = 6000;
/** A paused server-tool turn is resumed at most this many times. */
const MAX_CONTINUATIONS = 2;

export interface Citation {
  url: string;
  title: string;
  citedText: string;
  /** The sentence of the answer the citation backs. */
  claim: string;
  /** Page age as the search reports it (e.g. "3 weeks ago" or a date), when known. */
  pageAge?: string;
}

export interface SearchReply {
  ok: boolean;
  error?: string;
  model: string;
  text?: string;
  citations: Citation[];
  /** Whatever was billed, even when there is no usable answer. */
  usage?: TokenUsage;
}

export interface SearchRequest {
  system: string;
  prompt: string;
}

export type SearchWeb = (req: SearchRequest) => Promise<SearchReply>;

/** Claude with the web search tool. Never throws: it returns what was billed with or without an answer. */
export const searchWebWithClaude: SearchWeb = async ({ system, prompt }) => {
  const client = new Anthropic({ timeout: 180_000, maxRetries: 0 });
  const model = agentModel();
  const usage: Required<TokenUsage> = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, webSearches: 0 };
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: prompt }];
  let served = model;
  try {
    for (let i = 0; i <= MAX_CONTINUATIONS; i++) {
      const response = await client.messages.create({
        model,
        max_tokens: RESEARCH_MAX_TOKENS,
        thinking: { type: "adaptive" },
        output_config: { effort: "medium" },
        system,
        tools: [{ type: "web_search_20260209", name: "web_search", max_uses: MAX_SEARCHES }],
        messages,
      });
      served = response.model;
      const u = response.usage;
      usage.inputTokens += u.input_tokens;
      usage.outputTokens += u.output_tokens;
      usage.cacheReadTokens += u.cache_read_input_tokens ?? 0;
      usage.cacheWriteTokens += u.cache_creation_input_tokens ?? 0;
      usage.webSearches += u.server_tool_use?.web_search_requests ?? 0;
      if (response.stop_reason === "pause_turn") {
        messages.push({ role: "assistant", content: response.content });
        continue;
      }
      if (response.stop_reason === "refusal") return { ok: false, model: served, error: "Claude declined this research", citations: [], usage };
      if (response.stop_reason === "max_tokens") return { ok: false, model: served, error: "the research was cut off", citations: [], usage };
      return { ok: true, model: served, usage, ...readAnswer(response.content) };
    }
    return { ok: false, model: served, error: "the research took too many steps", citations: [], usage };
  } catch (e) {
    const billed = usage.inputTokens > 0 ? { usage } : {};
    return { ok: false, model: served, error: describeError(e), citations: [], ...billed };
  }
};

/** The answer text and its web citations, with each page's age from the search results. */
export function readAnswer(content: Anthropic.ContentBlock[]): { text: string; citations: Citation[] } {
  const ages = new Map<string, string>();
  for (const b of content) {
    if (b.type === "web_search_tool_result" && Array.isArray(b.content)) {
      for (const r of b.content) if (r.page_age) ages.set(r.url, r.page_age);
    }
  }
  const citations: Citation[] = [];
  const parts: string[] = [];
  for (const b of content) {
    if (b.type !== "text") continue;
    parts.push(b.text);
    for (const c of b.citations ?? []) {
      if (c.type !== "web_search_result_location") continue;
      citations.push({ url: c.url, title: c.title ?? c.url, citedText: c.cited_text, claim: b.text.trim(), pageAge: ages.get(c.url) });
    }
  }
  return { text: parts.join("").trim(), citations };
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/**
 * Findings from a reply: one per cited claim, deduplicated, each with its link and a date. Uncited text is
 * dropped, so nothing reaches the card without a source. The summary is kept only if something backs it.
 */
export function toFindings(reply: SearchReply, today: string): { findings: ResearchFinding[]; summary: string } {
  const seen = new Set<string>();
  const findings: ResearchFinding[] = [];
  for (const c of reply.citations) {
    const key = `${c.url}|${c.claim}`;
    if (seen.has(key) || !/^https?:\/\//.test(c.url)) continue;
    seen.add(key);
    findings.push({
      text: clip(c.claim || c.citedText, 320),
      title: clip(c.title, 120),
      url: c.url,
      date: c.pageAge ? `page dated ${c.pageAge}` : `read ${today}`,
    });
  }
  const summary = findings.length ? clip((reply.text ?? "").replace(/\s+/g, " ").trim(), 700) : "";
  return { findings: findings.slice(0, 8), summary };
}

const RULES =
  "Use the web search tool. Cite every fact. Only state what a source says; never invent numbers. Prefer sources from the last 12 months and say when something is older. Give the evidence against as well as for. Plain business English, no jargon. Four to six short sentences.";

export function ideaResearchRequest(idea: Idea): SearchRequest {
  const cat = idea.category ? CATEGORY_LABEL[idea.category as Category].toLowerCase() : "café";
  return {
    system: `You are the Scout agent's researcher for Cilantro, a café chain in Egypt. ${RULES} You never recommend picking an idea: the Launch Council decides.`,
    prompt: [
      `Product idea: ${idea.title} (${cat}).`,
      `Submitter's evidence: ${idea.evidence}`,
      "Find: (1) is it a rising trend worldwide, (2) in Egypt and the region, (3) how much people talk about it online (Google, Instagram/Facebook, TikTok), (4) similar products other cafés launched and how they did.",
    ].join("\n"),
  };
}

export function recipeResearchRequest(launch: Launch): SearchRequest {
  return {
    system: `You are the Formulator agent's researcher for Cilantro, a café chain in Egypt. ${RULES} You never choose the recipe or the price: the Launch Owner does.`,
    prompt: [
      `Product: ${launch.name} (${CATEGORY_LABEL[launch.category].toLowerCase()}).`,
      launch.spec.ingredients.length ? `Draft recipe: ${launch.spec.ingredients.map((i) => `${i.qty} ${i.unit} ${i.name}`).join(", ")}.` : "",
      "Find how cafés and recipe developers make this product: typical ingredients and portions, preparation steps, and what makes a version stand out. Prefer versions a busy café counter can make in under two minutes. Note anything that needs special equipment.",
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

export function forecastResearchRequest(launch: Launch): SearchRequest {
  return {
    system: `You are the Forecaster agent's researcher for Cilantro, a café chain in Egypt. ${RULES} You never set the forecast: the Launch Owner applies it.`,
    prompt: [
      `Product: ${launch.name} (${CATEGORY_LABEL[launch.category].toLowerCase()}), priced EGP ${launch.spec.proposedPriceEgp}.`,
      "Find what happened when other cafés or chains launched a similar product: how well it sold, how long demand lasted, and the price. Egypt first, then the Middle East, then elsewhere.",
    ].join("\n"),
  };
}
