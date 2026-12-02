/**
 * Ops capacity agent (rule-based, level 3: act and report). Scores what a new item asks of the store:
 * extra prep time at the station and new equipment. Blocks over the limit; only an Ops Excellence
 * person can override a block, with a reason (integrity rule 8). Never the Launch Owner.
 */
import type { CapacityCheck, Spec, User } from "@/lib/types";

export const DEFAULT_MAX_PREP_SECONDS = 90;

export type CapacityResult = Pick<CapacityCheck, "result" | "items">;

export function runCapacityCheck(spec: Spec, maxPrepSeconds = DEFAULT_MAX_PREP_SECONDS): CapacityResult {
  const prep = spec.prepSeconds ?? 0;
  const newKit = spec.equipment.filter((e) => e.isNew).map((e) => e.name);
  const items = [
    {
      label: "Prep time",
      ok: prep > 0 && prep <= maxPrepSeconds,
      detail: prep > 0 ? `${prep} seconds added at the station; the limit is ${maxPrepSeconds}` : "Not given yet",
    },
    {
      label: "Equipment",
      ok: newKit.length === 0,
      detail: newKit.length === 0 ? "Uses equipment the stores already have" : `New equipment needs Ops Excellence approval: ${newKit.join(", ")}`,
    },
  ];
  return { result: items.every((i) => i.ok) ? "pass" : "block", items };
}

/** What an override was granted for. If prep time or equipment changes, it lapses. */
export function capacitySignature(spec: Spec): string {
  return JSON.stringify([spec.prepSeconds ?? 0, spec.equipment.filter((e) => e.isNew).map((e) => e.name).sort()]);
}

export type CapacityStatus = "pass" | "block" | "overridden" | "not_run";

export function capacityStatus(check: CapacityCheck | undefined): CapacityStatus {
  if (!check) return "not_run";
  if (check.result === "pass") return "pass";
  return check.override ? "overridden" : "block";
}

/** Integrity rule 8: only the owning function overrides its agent's block. */
export function canOverrideCapacity(user: User): boolean {
  return user.role === "ops_excellence";
}
