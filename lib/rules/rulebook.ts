/**
 * The Rules page: business rules each function owns. Only the owning role edits its rule (integrity rule 8);
 * everyone else reads. Every change is logged. Finance's margin and price limits are edited per category.
 */
import type { QuarterLimits, Role, User } from "@/lib/types";
import { DEFAULT_MAX_PREP_SECONDS } from "@/lib/rules/capacity";
import { DEFAULT_NOTICE_WORKING_DAYS } from "@/lib/rules/schedule";

export const DEFAULT_STOCK_COVER_DAYS = 60;
export const DEFAULT_COMPLAINTS_BASELINE = 3;

export type RuleKey =
  | "maxPrepSeconds"
  | "maxLivePilotsPerArea"
  | "noticeWorkingDays"
  | "stockCoverDays"
  | "complaintsBaselinePer1000"
  | "menuSlots"
  | "launchBudgetEgp"
  | "assistantDailyCapUsd";

export interface RuleDef {
  key: RuleKey;
  label: string;
  unit: string;
  owner: Role;
  enforcedBy: string;
  min: number;
  max: number;
  fallback: number;
  /** Input step on the Rules page (default 1). */
  step?: number;
}

export const RULES: RuleDef[] = [
  { key: "maxPrepSeconds", label: "Most extra prep time per item", unit: "seconds", owner: "ops_excellence", enforcedBy: "Ops capacity agent", min: 10, max: 600, fallback: DEFAULT_MAX_PREP_SECONDS },
  { key: "maxLivePilotsPerArea", label: "Most live pilots per area", unit: "pilots", owner: "ops_excellence", enforcedBy: "Gate 2 check", min: 1, max: 10, fallback: 2 },
  { key: "noticeWorkingDays", label: "Store notice before a pilot starts", unit: "working days after Gate 1", owner: "it_erp", enforcedBy: "Gate 2 check (or Urgent with a reason)", min: 0, max: 30, fallback: DEFAULT_NOTICE_WORKING_DAYS },
  { key: "stockCoverDays", label: "Launch stock cover", unit: "days", owner: "supply", enforcedBy: "Pilot Analyst rollout plan", min: 7, max: 180, fallback: DEFAULT_STOCK_COVER_DAYS },
  { key: "complaintsBaselinePer1000", label: "Complaints baseline", unit: "per 1,000 units", owner: "quality", enforcedBy: "Scale rule (computed by code)", min: 0, max: 50, fallback: DEFAULT_COMPLAINTS_BASELINE },
  { key: "menuSlots", label: "New-item menu slots (one in, one out)", unit: "slots", owner: "ceo", enforcedBy: "Gate 3 Scale check", min: 1, max: 20, fallback: 3 },
  { key: "launchBudgetEgp", label: "Quarterly launch budget", unit: "EGP", owner: "finance", enforcedBy: "Finance agent: launch cost (capex + pilot stock) against what is left this quarter", min: 0, max: 100_000_000, fallback: 1_500_000 },
  { key: "assistantDailyCapUsd", label: "Assistant AI spend per employee per day", unit: "USD", owner: "ceo", enforcedBy: "Ask the Launch Engine (resets at midnight, Cairo time)", min: 0, max: 20, fallback: 1, step: 0.05 },
];

export const ruleValue = (q: QuarterLimits, key: RuleKey): number => q[key] ?? RULES.find((r) => r.key === key)!.fallback;

export function canEditRule(user: User, key: RuleKey): { ok: boolean; why?: string } {
  const def = RULES.find((r) => r.key === key);
  if (!def) return { ok: false, why: "Unknown rule." };
  if (user.role !== def.owner) return { ok: false, why: "Only the team that owns this rule changes it." };
  return { ok: true };
}
