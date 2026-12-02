/**
 * Team pack rules (Prepare stage). Pure functions; the data store enforces them on every write.
 * The Brief agent drafts each pack; only a person in that team approves it (maker ≠ checker).
 */
import type { Launch, PackTeam, Role, TeamPack, User } from "@/lib/types";
import type { Allowed } from "@/lib/rules/gates";

export const PACK_TEAMS: PackTeam[] = ["marcom", "training", "it_erp", "quality", "supply"];

export const PACK_TEAM_LABEL: Record<PackTeam, string> = {
  marcom: "Marcom",
  training: "Training",
  it_erp: "IT and ERP",
  quality: "Quality",
  supply: "Supply Chain",
};

export const PACK_TITLE: Record<PackTeam, string> = {
  marcom: "Launch Story and Menu Copy",
  training: "Build Card and Crew Script",
  it_erp: "Item Coding Sheet",
  quality: "Inspection Checklist",
  supply: "First Pilot Order",
};

/** The role that approves each team's pack. */
export const PACK_APPROVER: Record<PackTeam, Role> = {
  marcom: "marcom",
  training: "training",
  it_erp: "it_erp",
  quality: "quality",
  supply: "supply",
};

export type PackState = "missing" | "draft" | "changes_requested" | "approved" | "out_of_date";

export function packState(launch: Launch, team: PackTeam): PackState {
  const p = launch.packs?.[team];
  if (!p) return "missing";
  if (p.recordVersion !== launch.version) return "out_of_date";
  return p.status;
}

/** Teams whose pack is not yet approved against the current record version. */
export function packsWaiting(launch: Launch): PackTeam[] {
  return PACK_TEAMS.filter((t) => packState(launch, t) !== "approved");
}

/** Teams the agent should (re)draft: no pack yet, or drafted from an older record version. */
export function teamsToDraft(launch: Launch): PackTeam[] {
  return PACK_TEAMS.filter((t) => {
    const s = packState(launch, t);
    return s === "missing" || s === "out_of_date";
  });
}

export function canGeneratePacks(user: User, launch: Launch): Allowed {
  if (user.role !== "launch_owner") return { ok: false, why: "Only a Launch Owner asks the Brief agent for team packs." };
  if (launch.stage !== "prepare" || !launch.lockedAt) {
    return { ok: false, why: "Team packs are drafted after Spec lock, in the Prepare stage." };
  }
  if (teamsToDraft(launch).length === 0) return { ok: false, why: "Every team already has a current pack." };
  return { ok: true };
}

function openPack(launch: Launch, team: PackTeam): TeamPack | undefined {
  if (launch.stage !== "prepare") return undefined;
  return launch.packs?.[team];
}

export function canDecidePack(user: User, launch: Launch, team: PackTeam): Allowed {
  const pack = openPack(launch, team);
  if (!pack) return { ok: false, why: "There is no pack to decide on." };
  if (user.role !== PACK_APPROVER[team]) {
    return { ok: false, why: `Only ${PACK_TEAM_LABEL[team]} approves the ${PACK_TEAM_LABEL[team]} pack.` };
  }
  // Integrity rule 1: whoever prepared it can't approve it. The agent prepares; the owner asked for it.
  if (user.id === launch.ownerId || `user:${user.id}` === pack.preparedBy) {
    return { ok: false, why: "You prepared this, so you can't approve it (maker ≠ checker)." };
  }
  const s = packState(launch, team);
  if (s === "out_of_date") return { ok: false, why: "The record changed since this draft. Ask the agent for a new one." };
  if (s !== "draft") return { ok: false, why: "This pack isn't waiting for a decision." };
  return { ok: true };
}

/** The reviewing team may edit the agent's draft before approving it; the edit is logged. Same rules as deciding. */
export function canEditPack(user: User, launch: Launch, team: PackTeam): Allowed {
  return canDecidePack(user, launch, team);
}

/** T15: re-running the agent over an approved pack asks first; if confirmed, the approval resets. */
export function canRedraftPack(user: User, launch: Launch, team: PackTeam, confirmOverwrite = false): Allowed {
  const pack = openPack(launch, team);
  if (!pack) return { ok: false, why: "There is no pack to redraft." };
  if (user.role !== "launch_owner" && user.role !== PACK_APPROVER[team]) {
    return { ok: false, why: `Only the Launch Owner or ${PACK_TEAM_LABEL[team]} asks for a new draft.` };
  }
  if (packState(launch, team) === "approved" && !confirmOverwrite) {
    return { ok: false, why: `This pack is approved. Confirm to overwrite it; ${PACK_TEAM_LABEL[team]}'s approval will reset.` };
  }
  return { ok: true };
}
