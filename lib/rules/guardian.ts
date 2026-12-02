/**
 * Who deals with a Guardian flag. The agent only raises and reports; Quality, Supply Chain or Ops Excellence
 * decide what to do and close it with a note. Nobody else, and never the agent.
 */
import type { GuardianFlag, Launch, Role, User } from "@/lib/types";

type Allowed = { ok: boolean; why?: string };

export const FLAG_LABEL: Record<GuardianFlag["kind"], string> = {
  complaints: "Complaint spike",
  stock: "Stock-out risk",
  audit: "Audit miss",
};

/** The owning team, plus Ops Excellence for anything in the store's operation (not stock). */
export function flagDeciders(flag: GuardianFlag): Role[] {
  return flag.kind === "stock" ? [flag.ownerRole] : [flag.ownerRole, "ops_excellence"];
}

export function canResolveFlag(user: User, launch: Launch, flagId: string): Allowed {
  const flag = launch.guardianFlags?.find((f) => f.id === flagId);
  if (!flag) return { ok: false, why: "Flag not found." };
  if (flag.status !== "open") return { ok: false, why: "Already closed." };
  if (!flagDeciders(flag).includes(user.role)) {
    return { ok: false, why: flag.kind === "stock" ? "Supply Chain deals with stock flags." : "Quality or Ops Excellence deals with this flag." };
  }
  return { ok: true };
}

export const openFlags = (launch: Launch) => (launch.guardianFlags ?? []).filter((f) => f.status === "open");
