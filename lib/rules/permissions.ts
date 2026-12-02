import type { Launch, User } from "@/lib/types";

/** Only a Launch Owner edits the Launch Record, and only before Spec lock (Gate 1). */
export function canEditSpec(user: User, launch: Launch): boolean {
  if (launch.lockedAt) return false;
  return user.role === "launch_owner";
}

export function canCreateLaunch(user: User): boolean {
  return user.role === "launch_owner";
}
