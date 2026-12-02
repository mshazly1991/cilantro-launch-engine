import type { Launch, User } from "@/lib/types";

/** Only a Launch Owner edits the Launch Record, and only before Spec lock (Gate 1). */
export function canEditSpec(user: User, launch: Launch): boolean {
  if (launch.lockedAt) return false;
  return user.role === "launch_owner";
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
