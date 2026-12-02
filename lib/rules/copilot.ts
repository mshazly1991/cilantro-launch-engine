/**
 * Station copilot access: crew questions are answered from the approved Training pack of a product that is in
 * stores (pilot, rollout or sustain). Open to every role except the Admin.
 */
import type { Launch, TeamPack, User } from "@/lib/types";

type Allowed = { ok: boolean; why?: string };

export const IN_STORES: Launch["stage"][] = ["pilot", "rollout", "sustain"];

export function approvedTrainingPack(launch: Launch): TeamPack | undefined {
  const p = launch.packs?.training;
  return p && p.status === "approved" && p.recordVersion === launch.version ? p : undefined;
}

export function canAskCopilot(user: User, launch: Launch): Allowed {
  if (user.role === "admin") return { ok: false, why: "The Admin manages users only." };
  if (!IN_STORES.includes(launch.stage)) return { ok: false, why: "The product isn't in stores." };
  if (!approvedTrainingPack(launch)) return { ok: false, why: "There's no approved Training pack for this product." };
  return { ok: true };
}
