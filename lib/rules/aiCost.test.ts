import { describe, expect, it } from "vitest";
import type { AuditEvent } from "@/lib/types";
import { MAX_OUTPUT_TOKENS, costUsd, outputAllowance, priceFor, spentOn, toAiUsage, worstCaseUsd } from "@/lib/rules/aiCost";

describe("Claude cost", () => {
  it("prices Opus 5.5 at USD 4 in / 20 out per million, thinking counted as output", () => {
    expect(costUsd("claude-opus-5-5", { inputTokens: 1_000_000, outputTokens: 0 })).toBe(4);
    expect(costUsd("claude-opus-5-5", { inputTokens: 2_000, outputTokens: 3_000 })).toBeCloseTo(0.008 + 0.06, 6);
  });

  it("matches dated model ids, and prices unknown models as the most expensive", () => {
    expect(priceFor("claude-opus-5-5-20261101").output).toBe(20);
    expect(priceFor("claude-opus-5").output).toBe(25);
    expect(priceFor("some-new-model").output).toBe(50);
  });
});

describe("Assistant daily cap", () => {
  const ev = (at: string, userId: string, costUsd: number, actor = "agent:assistant"): AuditEvent => ({
    id: at + userId,
    at,
    actor,
    action: "Answered a question",
    details: "",
    aiUsage: { userId, model: "claude-opus-5-5", inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd },
  });

  it("sums today's spend per person, by Cairo date", () => {
    const log = [
      ev("2026-12-03T08:00:00.000Z", "u-a", 0.3),
      ev("2026-12-03T21:30:00.000Z", "u-a", 0.2), // 23:30 Cairo: still the 3rd
      ev("2026-12-03T22:30:00.000Z", "u-a", 0.4), // 00:30 Cairo on the 4th
      ev("2026-12-03T09:00:00.000Z", "u-b", 0.9), // someone else
      ev("2026-12-03T09:00:00.000Z", "u-a", 5, "agent:brief"), // another agent: not the assistant's cap
    ];
    expect(spentOn(log, "u-a", "2026-12-03")).toBeCloseTo(0.5, 6);
    expect(spentOn(log, "u-a", "2026-12-04")).toBeCloseTo(0.4, 6);
  });

  it("sizes each call so even the worst case stays inside what is left", () => {
    for (const remaining of [1, 0.5, 0.2, 0.07]) {
      const out = outputAllowance(remaining, "claude-opus-5-5", 3_000);
      expect(out).toBeGreaterThan(0);
      expect(out).toBeLessThanOrEqual(MAX_OUTPUT_TOKENS);
      expect(worstCaseUsd("claude-opus-5-5", 3_000, out)).toBeLessThanOrEqual(remaining);
    }
  });

  it("doesn't call when too little is left to think and answer", () => {
    expect(outputAllowance(0, "claude-opus-5-5", 3_000)).toBe(0);
    expect(outputAllowance(0.04, "claude-opus-5-5", 3_000)).toBe(0);
    expect(outputAllowance(-0.1, "claude-opus-5-5", 3_000)).toBe(0);
  });

  it("records who pays and what it cost", () => {
    const u = toAiUsage("u-a", "claude-opus-5-5", { inputTokens: 1000, outputTokens: 1000, cacheReadTokens: 1000 });
    expect(u).toMatchObject({ userId: "u-a", cacheWriteTokens: 0 });
    expect(u.costUsd).toBeCloseTo(0.004 + 0.02 + 0.0002, 6);
  });
});
