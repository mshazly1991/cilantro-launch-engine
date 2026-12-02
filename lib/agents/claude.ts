/**
 * Shared Claude call for the LLM agents (Brief, Pilot Readout). Server-only: the key never reaches the browser.
 */
import Anthropic from "@anthropic-ai/sdk";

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

export function describeError(e: unknown): string {
  if (e instanceof Anthropic.APIError) return `Claude API error ${e.status ?? ""}`.trim();
  return e instanceof Error ? e.message : "Unknown error";
}
