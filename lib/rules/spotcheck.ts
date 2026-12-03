/**
 * Monthly spot-check: Finance and Quality review 10% of agent outputs. An error lowers that agent's
 * autonomy level by one (never below 1, "draft only"). Agents never review themselves.
 */
import type { AuditEvent, GateId, Launch, Role, SpotCheck, User } from "@/lib/types";
import { pilotDaysRun } from "@/lib/rules/pilot";
import { cairoDate } from "@/lib/rules/dates";
import { financeStatus } from "@/lib/agents/finance";
import { capacityStatus } from "@/lib/rules/capacity";

export const SAMPLE_SHARE = 0.1;

/** Starting autonomy: 3 = act and report, 2 = act after approval, 1 = draft only. */
export const AGENT_LEVELS: Record<string, number> = {
  tiering: 3,
  finance: 3,
  capacity: 3,
  readout: 3,
  guardian: 3,
  setup: 2,
  brief: 1,
  portfolio: 1,
  scout: 1,
  formulator: 1,
  forecaster: 1,
  studio: 1,
  copilot: 1,
  assistant: 1,
};

/** Every agent that writes to the audit log, so the spot-check covers all of them (milestone 13). */
export const AGENT_LABEL: Record<string, string> = {
  tiering: "Tiering agent",
  finance: "Finance agent",
  capacity: "Ops capacity agent",
  readout: "Pilot Analyst",
  guardian: "Guardian agent",
  setup: "Setup agent",
  brief: "Brief agent",
  portfolio: "Portfolio agent",
  scout: "Scout agent",
  formulator: "Formulator agent",
  forecaster: "Forecaster agent",
  studio: "Studio agent",
  copilot: "Station copilot",
  assistant: "Launch Engine assistant",
};

export const LEVEL_LABEL: Record<number, string> = { 1: "Level 1 · draft only", 2: "Level 2 · act after approval", 3: "Level 3 · act and report" };

/** The Cairo month an output belongs to. */
const monthOf = (iso: string) => cairoDate(iso).slice(0, 7);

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

/**
 * Enforcement: an act-and-report agent that drops below Level 3 no longer counts on its own. Its result on a
 * launch counts at the gate only after a person in the owning team confirms it (integrity rule 8: that function).
 */
export const CONFIRMER: Record<string, Role> = {
  tiering: "quality",
  finance: "finance",
  capacity: "ops_excellence",
  readout: "experiment_lead",
};

export const needsConfirmation = (agent: string, level: number) => agent in CONFIRMER && level < 3;

/** Agents whose result each gate relies on. */
export const GATE_AGENTS: Partial<Record<GateId, string[]>> = {
  G0: ["tiering"],
  G1: ["tiering", "finance", "capacity"],
  G3: ["readout"],
};

/**
 * What a confirmation covers: the record version and the agent's result on it (or, for the Pilot Analyst, the pilot
 * day). Results can change without a new version (limits or budget move), so the result is part of it: it lapses then too.
 */
export function confirmationBasis(agent: string, launch: Launch, today: string): string {
  switch (agent) {
    case "readout":
      return `day ${pilotDaysRun(launch, today)}`;
    case "tiering":
      return `version ${launch.version} · Tier ${launch.tier}`;
    case "finance":
      return `version ${launch.version} · Finance ${financeStatus(launch.financeCheck)}`;
    case "capacity":
      return `version ${launch.version} · capacity ${capacityStatus(launch.capacityCheck)}`;
    default:
      return `version ${launch.version}`;
  }
}

export function isConfirmed(agent: string, launch: Launch, today: string): boolean {
  const basis = confirmationBasis(agent, launch, today);
  return Boolean(launch.agentConfirmations?.some((c) => c.agent === agent && c.basis === basis));
}

export function canConfirmAgent(user: User, agent: string, level: number): { ok: boolean; why?: string } {
  if (!needsConfirmation(agent, level)) return { ok: false, why: "This agent still acts on its own; nothing to confirm." };
  if (user.role !== CONFIRMER[agent]) return { ok: false, why: "Only the team that owns this agent's area confirms its result." };
  return { ok: true };
}
