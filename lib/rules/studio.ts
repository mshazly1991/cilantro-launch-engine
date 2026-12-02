/**
 * Studio agent rules (Prepare, Level 1). It writes image and video briefs from the locked record and the
 * approved Marcom pack. Marcom approves the brief; nothing customer-facing is published by the agent.
 */
import type { Launch, User } from "@/lib/types";

const STAGES: Launch["stage"][] = ["prepare", "pilot"];

/** The Marcom pack the brief is written from: approved and for the current record. */
export function approvedMarcomPack(launch: Launch) {
  const p = launch.packs?.marcom;
  return p && p.status === "approved" && p.recordVersion === launch.version ? p : undefined;
}

export function studioBriefStale(launch: Launch): boolean {
  const b = launch.studioBrief;
  const p = approvedMarcomPack(launch);
  return !!b && (!p || b.marcomDraftNumber !== p.draftNumber || b.recordVersion !== launch.version);
}

/** Marcom or the Launch Owner asks for the brief, once the Marcom pack is approved. */
export function canRequestStudio(user: User, launch: Launch): { ok: boolean; why?: string } {
  if (user.role !== "marcom" && user.role !== "launch_owner") return { ok: false, why: "Marcom or the Launch Owner asks the Studio agent." };
  if (!STAGES.includes(launch.stage)) return { ok: false, why: "Studio works in Prepare and Pilot, from the locked record." };
  if (!approvedMarcomPack(launch)) return { ok: false, why: "Marcom approves its pack first; Studio writes from it." };
  return { ok: true };
}

/** Only Marcom approves or sends back the brief. The agent prepared it, so it never approves it (maker ≠ checker). */
export function canDecideStudio(user: User, launch: Launch): { ok: boolean; why?: string } {
  if (user.role !== "marcom") return { ok: false, why: "Only Marcom approves the image and video brief." };
  const b = launch.studioBrief;
  if (!b) return { ok: false, why: "No brief yet." };
  if (b.status !== "draft") return { ok: false, why: "Already decided. Ask Studio for a new draft to change it." };
  if (studioBriefStale(launch)) return { ok: false, why: "The Marcom pack changed since this brief. Ask Studio again." };
  return { ok: true };
}
