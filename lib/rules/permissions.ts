import type { Launch, User } from "@/lib/types";

/** Only a Launch Owner edits the Launch Record, and only before Spec lock (Gate 1). */
export function canEditSpec(user: User, launch: Launch): boolean {
  if (launch.lockedAt) return false;
  return user.role === "launch_owner";
}

/** W7/W8: the Launch Owner records the Tasting Team's and the customer test's results in Design. */
export function canRecordTests(user: User, launch: Launch): { ok: boolean; why?: string } {
  if (user.role !== "launch_owner") return { ok: false, why: "The Launch Owner records taste and customer tests." };
  if (launch.stage !== "design" || launch.lockedAt) return { ok: false, why: "Taste and customer tests are recorded in Design, before Spec lock." };
  return { ok: true };
}

/** Go-live before the stores' notice period: the Launch Owner marks it Urgent, with a reason. */
export function canMarkUrgent(user: User, launch: Launch): { ok: boolean; why?: string } {
  if (user.role !== "launch_owner") return { ok: false, why: "Only a Launch Owner marks a launch Urgent." };
  if (launch.stage !== "prepare") return { ok: false, why: "Urgent applies in Prepare, before Go-live." };
  if (launch.urgent) return { ok: false, why: "Already marked Urgent." };
  return { ok: true };
}

export function canCreateLaunch(user: User): boolean {
  return user.role === "launch_owner";
}

/** Integrity rule 8: an agent block is overridden only by a person in that function. */
export function canOverrideFinance(user: User): boolean {
  return user.role === "finance";
}

/** Finance owns the margin and price limits the Finance agent applies. */
export function canEditLimits(user: User): boolean {
  return user.role === "finance";
}

/** The Admin assigns roles. Nobody else does, and the Admin never edits launch data. */
export function canManageUsers(user: User): boolean {
  return user.role === "admin";
}
