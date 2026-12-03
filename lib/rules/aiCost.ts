/**
 * Claude cost and the assistant's daily cap (milestone 12). Pure functions.
 *
 * Spend is never stored separately: each Claude call's cost sits on its (append-only) audit event,
 * and today's spend is the sum of those events for the person, by Cairo date. Before a call, the
 * output allowance is sized so the worst case still fits what is left, so the cap can't be overshot.
 */
import type { AiUsage, AuditEvent } from "@/lib/types";
import { cairoDate } from "@/lib/rules/dates";

/** USD per million tokens. Thinking is billed as output. Source: Anthropic list prices (claude-api reference, 2026-12). */
export interface ModelPrice {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export const PRICES: Record<string, ModelPrice> = {
  "claude-fable-5-2": { input: 8, output: 40, cacheRead: 0.2, cacheWrite: 10 },
  "claude-fable-5-1": { input: 10, output: 50, cacheRead: 0.25, cacheWrite: 12.5 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  "claude-opus-5": { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
};

/** An unknown model is priced as the most expensive one, so the cap errs on the safe side. */
const MOST_EXPENSIVE = PRICES["claude-fable-5-1"];

export function priceFor(model: string): ModelPrice {
  // Responses may carry a dated id (e.g. "claude-opus-5-5-20261101"): match the longest known prefix.
  const key = Object.keys(PRICES)
    .filter((k) => model === k || model.startsWith(`${k}-`))
    .sort((a, b) => b.length - a.length)[0];
  return key ? PRICES[key] : MOST_EXPENSIVE;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  /** Web searches Claude ran (milestone 13 research), billed per search on top of tokens. */
  webSearches?: number;
}

/** USD per web search: USD 10 per 1,000 (Anthropic list price). */
export const WEB_SEARCH_USD = 0.01;

export function costUsd(model: string, u: TokenUsage): number {
  const p = priceFor(model);
  const usd =
    (u.inputTokens * p.input + u.outputTokens * p.output + (u.cacheReadTokens ?? 0) * p.cacheRead + (u.cacheWriteTokens ?? 0) * p.cacheWrite) / 1_000_000 +
    (u.webSearches ?? 0) * WEB_SEARCH_USD;
  return Math.round(usd * 1_000_000) / 1_000_000;
}

export function toAiUsage(userId: string, model: string, u: TokenUsage): AiUsage {
  return {
    userId,
    model,
    inputTokens: u.inputTokens,
    outputTokens: u.outputTokens,
    cacheReadTokens: u.cacheReadTokens ?? 0,
    cacheWriteTokens: u.cacheWriteTokens ?? 0,
    ...(u.webSearches ? { webSearches: u.webSearches } : {}),
    costUsd: costUsd(model, u),
  };
}

/** What this person's assistant questions cost on this Cairo day, from the audit log. */
export function spentOn(audit: AuditEvent[], userId: string, day: string, actor = "agent:assistant"): number {
  const total = audit
    .filter((e) => e.actor === actor && e.aiUsage?.userId === userId && cairoDate(e.at) === day)
    .reduce((s, e) => s + e.aiUsage!.costUsd, 0);
  return Math.round(total * 1_000_000) / 1_000_000;
}

/** A deliberately high guess (about 3 characters a token), so the worst case is over- rather than under-counted. */
export const estimateInputTokens = (text: string) => Math.ceil(text.length / 3) + 200;

/** Below this there is no room to think and answer, so the assistant doesn't call Claude. */
export const MIN_OUTPUT_TOKENS = 2000;
/** The most one answer may use, thinking included. */
export const MAX_OUTPUT_TOKENS = 12_000;

/**
 * The output allowance for one call: as much as fits what is left today after the input, capped at MAX_OUTPUT_TOKENS.
 * Returns 0 when less than MIN_OUTPUT_TOKENS fits, meaning: don't call.
 */
export function outputAllowance(remainingUsd: number, model: string, inputTokens: number): number {
  const p = priceFor(model);
  const left = remainingUsd - (inputTokens * p.input) / 1_000_000;
  if (left <= 0) return 0;
  const fits = Math.floor((left * 1_000_000) / p.output);
  return fits < MIN_OUTPUT_TOKENS ? 0 : Math.min(fits, MAX_OUTPUT_TOKENS);
}

/** The most a call with this allowance could cost. */
export const worstCaseUsd = (model: string, inputTokens: number, maxOutputTokens: number) =>
  costUsd(model, { inputTokens, outputTokens: maxOutputTokens });

export const usd = (n: number) => `USD ${n < 0.01 && n > 0 ? n.toFixed(4) : n.toFixed(2)}`;
