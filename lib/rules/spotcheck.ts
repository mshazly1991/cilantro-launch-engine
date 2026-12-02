/**
 * Monthly spot-check: Finance and Quality review 10% of agent outputs. An error lowers that agent's
 * autonomy level by one (never below 1, "draft only"). Agents never review themselves.
 */
import type { AuditEvent, SpotCheck, User } from "@/lib/types";

export const SAMPLE_SHARE = 0.1;

/** Starting autonomy: 3 = act and report, 2 = act after approval, 1 = draft only. */
export const AGENT_LEVELS: Record<string, number> = {
  tiering: 3,
  finance: 3,
  capacity: 3,
  readout: 3,
  brief: 1,
  portfolio: 1,
};

export const AGENT_LABEL: Record<string, string> = {
  tiering: "Tiering agent",
  finance: "Finance agent",
  capacity: "Ops capacity agent",
  readout: "Pilot Analyst",
  brief: "Brief agent",
  portfolio: "Portfolio agent",
};

export const LEVEL_LABEL: Record<number, string> = { 1: "Level 1 · draft only", 2: "Level 2 · act after approval", 3: "Level 3 · act and report" };

const monthOf = (iso: string) => iso.slice(0, 7);

/** Small stable hash so the month's sample doesn't change between page loads. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * About 10% of this month's agent outputs. Each output is in or out by a fixed hash, so the sample
 * doesn't move as new outputs arrive. With none picked, the single lowest-hash output is checked.
 */
export function monthlySample(audit: AuditEvent[], month: string): AuditEvent[] {
  const outputs = audit.filter((e) => e.actor.startsWith("agent:") && monthOf(e.at) === month);
  if (outputs.length === 0) return [];
  const key = (e: AuditEvent) => hash(`${month}:${e.id}`);
  const picked = outputs.filter((e) => key(e) % Math.round(1 / SAMPLE_SHARE) === 0);
  return picked.length > 0 ? picked : [outputs.reduce((a, b) => (key(b) < key(a) ? b : a))];
}

export function canSpotCheck(user: User): { ok: boolean; why?: string } {
  if (user.role !== "finance" && user.role !== "quality") return { ok: false, why: "Finance and Quality run the spot-check." };
  return { ok: true };
}

/** Current level: the starting level, minus one per error found. */
export function agentLevel(agent: string, checks: SpotCheck[]): number {
  const start = AGENT_LEVELS[agent] ?? 1;
  const errors = checks.filter((c) => c.agent === agent && c.verdict === "error").length;
  return Math.max(1, start - errors);
}
