/**
 * Shared Claude calls for the LLM agents (Brief, Studio, Pilot Readout, the assistant). Server-only: the key never reaches the browser.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { TokenUsage } from "@/lib/rules/aiCost";

export const DEFAULT_MODEL = "claude-opus-5-5";

/** Models that accept the server-side refusal fallback. */
const FALLBACK_MODELS = ["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"];

export function aiConnected(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export function agentModel(): string {
  return process.env.ANTHROPIC_MODEL || DEFAULT_MODEL;
}

/** One request, one text answer. Throws on refusal, truncation or an empty reply. */
export async function askClaude(system: string, prompt: string): Promise<{ text: string; model: string }> {
  const client = new Anthropic({ timeout: 90_000, maxRetries: 1 });
  const model = agentModel();
  const useFallback = FALLBACK_MODELS.includes(model);
  const response = await client.beta.messages.create({
    model,
    max_tokens: 8000,
    output_config: { effort: "medium" },
    system,
    messages: [{ role: "user", content: prompt }],
    ...(useFallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
  });
  if (response.stop_reason === "refusal") throw new Error("Claude declined this request");
  if (response.stop_reason === "max_tokens") throw new Error("Claude's draft was cut off");
  const text = response.content
    .filter((b) => b.type === "text")
    .map((b) => (b as { text: string }).text)
    .join("\n")
    .trim();
  if (!text) throw new Error("Claude returned an empty draft");
  return { text, model: response.model };
}

export interface MeteredReply {
  ok: boolean;
  text?: string;
  /** Why there is no usable answer (refusal, cut off, API error). */
  error?: string;
  model: string;
  /** Present whenever Claude answered at all, even with a refusal or a cut-off: those tokens are still billed. */
  usage?: TokenUsage;
}

export interface MeteredRequest {
  system: string;
  prompt: string;
  /** Thinking and answer together; sized by the caller to fit the person's daily cap. */
  maxTokens: number;
  effort?: "low" | "medium" | "high";
}

export type AskMetered = (req: MeteredRequest) => Promise<MeteredReply>;

/**
 * One question with adaptive thinking, metered. Never throws: it returns what was billed with or without an answer,
 * so the cost can always be logged against the person's allowance.
 */
export const askClaudeMetered: AskMetered = async ({ system, prompt, maxTokens, effort = "high" }) => {
  const client = new Anthropic({ timeout: 120_000, maxRetries: 0 });
  const model = agentModel();
  try {
    // No server-side fallback here: a fallback model could cost more than the allowance was sized for.
    const response = await client.messages.create({
      model,
      max_tokens: maxTokens,
      thinking: { type: "adaptive" },
      output_config: { effort },
      system,
      messages: [{ role: "user", content: prompt }],
    });
    const u = response.usage;
    const usage: TokenUsage = {
      inputTokens: u.input_tokens,
      outputTokens: u.output_tokens,
      cacheReadTokens: u.cache_read_input_tokens ?? 0,
      cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
    };
    const base = { model: response.model, usage };
    if (response.stop_reason === "refusal") return { ...base, ok: false, error: "Claude declined this question" };
    if (response.stop_reason === "max_tokens") return { ...base, ok: false, error: "the answer ran past today's remaining allowance" };
    const text = response.content
      .filter((b) => b.type === "text")
      .map((b) => (b as { text: string }).text)
      .join("\n")
      .trim();
    return text ? { ...base, ok: true, text } : { ...base, ok: false, error: "Claude returned an empty answer" };
  } catch (e) {
    // No response means nothing billed that we can see; retries are off so a failure is never billed twice.
    return { ok: false, model, error: describeError(e) };
  }
};

export function describeError(e: unknown): string {
  if (e instanceof Anthropic.APIError) return `Claude API error ${e.status ?? ""}`.trim();
  return e instanceof Error ? e.message : "Unknown error";
}
