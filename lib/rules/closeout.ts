/**
 * Go-live and wind-down steps that belong to one team each:
 * IT publishes the product before Go-live; Ops Excellence confirms an early stop when the stop rule is hit;
 * after Stop or Kill, IT deactivates it (1 day) and Supply Chain clears the stock (3 days).
 */
import type { CloseOutTask, Launch, User } from "@/lib/types";
import type { Readout } from "@/lib/rules/pilot";

export const PUBLISH_CHANNELS = ["POS", "Cilantro app", "Talabat"];

type Allowed = { ok: boolean; why?: string };

export function canPublish(user: User, launch: Launch): Allowed {
  if (user.role !== "it_erp") return { ok: false, why: "Only IT publishes the product." };
  if (launch.stage !== "prepare") return { ok: false, why: "Products are published in the Prepare stage." };
  if (launch.published) return { ok: false, why: "Already published." };
  const it = launch.packs?.it_erp;
  if (!it || it.status !== "approved" || it.recordVersion !== launch.version) {
    return { ok: false, why: "Approve the IT and ERP pack first." };
  }
  return { ok: true };
}

/** W19: the agent flags the stop rule; Ops Excellence confirms the early stop. */
export function canConfirmEarlyStop(user: User, launch: Launch, readout: Readout): Allowed {
  if (user.role !== "ops_excellence") return { ok: false, why: "Ops Excellence confirms an early stop." };
  if (launch.stage !== "pilot") return { ok: false, why: "The pilot isn't running." };
  if (!readout.stop.triggered) return { ok: false, why: "The stop rule hasn't been hit." };
  const g3 = launch.gates?.G3.status;
  if (g3 === "in_review" || g3 === "waiting_exception") return { ok: false, why: "The council is already deciding at Gate 3." };
  return { ok: true };
}

const addDays = (iso: string, days: number) => new Date(Date.parse(iso) + days * 86_400_000).toISOString().slice(0, 10);

/** W24: the close-out tasks created on Stop or Kill. */
export function closeOutTasks(at: string): CloseOutTask[] {
  return [
    { key: "deactivate", label: "Deactivate on POS, the app and Talabat", role: "it_erp", dueDate: addDays(at, 1) },
    { key: "clear_stock", label: "Clear the remaining stock", role: "supply", dueDate: addDays(at, 3) },
  ];
}

export function canCompleteCloseOut(user: User, launch: Launch, key: CloseOutTask["key"]): Allowed {
  const task = launch.closeOut?.find((t) => t.key === key);
  if (!task) return { ok: false, why: "No such task." };
  if (task.doneAt) return { ok: false, why: "Already done." };
  if (user.role !== task.role) return { ok: false, why: "Only the team that owns this task marks it done." };
  return { ok: true };
}
