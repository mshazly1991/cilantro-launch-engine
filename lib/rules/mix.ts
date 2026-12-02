import type { Launch, Tier } from "@/lib/types";

export const TARGET_MIX: Record<Tier, number> = { 1: 60, 2: 30, 3: 10 };

export interface MixResult {
  total: number;
  counts: Record<Tier, number>;
  pct: Record<Tier, number>;
  warnings: string[];
}

/** Portfolio mix of active (not stopped or retired) launches against the 60/30/10 target. */
export function portfolioMix(launches: Launch[]): MixResult {
  const active = launches.filter((l) => l.stage !== "stopped" && l.stage !== "retired");
  const counts: Record<Tier, number> = { 1: 0, 2: 0, 3: 0 };
  for (const l of active) counts[l.tier] += 1;
  const total = active.length;
  const share = (n: number) => (total === 0 ? 0 : Math.round((n / total) * 1000) / 10);
  const pct: Record<Tier, number> = { 1: share(counts[1]), 2: share(counts[2]), 3: share(counts[3]) };

  const warnings: string[] = [];
  if (total > 0 && counts[3] === 0) warnings.push("No bets in the pipeline. It may be getting too safe.");
  if (pct[1] > 70) warnings.push("Variations are above 70%. Watch for near-duplicates on the menu.");
  return { total, counts, pct, warnings };
}
