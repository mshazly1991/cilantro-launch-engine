/**
 * Setup agent rules (Level 2: act after approval). The agent prepares ERP, POS, app and Talabat changes as a
 * change list; it applies one only after a named IT person approves it, and only for the stores and dates the
 * plan approves: the pilot's test stores before Go-live (never a control store, no delivery apps), then one
 * rollout area per week, areas 1 → 5. Enforced in the data layer.
 */
import type { Launch, SetupChangeList, SetupSystem, Store, User } from "@/lib/types";
import { daysLive, ON_MENU } from "@/lib/rules/portfolio";
import { cairoDate } from "@/lib/rules/dates";

export const PILOT_CHANNELS: SetupSystem[] = ["POS", "Cilantro app"];
export const ROLLOUT_CHANNELS: SetupSystem[] = ["POS", "Cilantro app", "Talabat"];
export const SETUP_SOURCE = "Simulated: no live ERP, app or Talabat access yet";

type Allowed = { ok: boolean; why?: string };

const addDays = (iso: string, days: number) => new Date(Date.parse(iso) + days * 86_400_000).toISOString().slice(0, 10);

export interface SetupStep {
  phase: SetupChangeList["phase"];
  area?: number;
  week?: number;
  effectiveDate: string;
  approvedStoreIds: string[];
}

/** What Setup should prepare next: the pilot set-up in Prepare, then the next rollout area. */
export function nextSetupStep(launch: Launch, stores: Store[], today: string): SetupStep | undefined {
  const applied = (launch.setup ?? []).filter((s) => s.status === "applied");
  if (launch.stage === "prepare") {
    if (applied.some((s) => s.phase === "pilot")) return undefined;
    return { phase: "pilot", effectiveDate: today, approvedStoreIds: launch.pilotDesign?.testStoreIds ?? [] };
  }
  // No list at all: a sample launch rolled out before the Setup agent existed (Scale starts an empty list).
  if (!ON_MENU.includes(launch.stage) || !launch.rolloutStartedAt || !launch.setup) return undefined;
  const areas = [...new Set(stores.map((s) => s.area))].sort((a, b) => a - b);
  const done = new Set(applied.filter((s) => s.phase === "area").map((s) => s.area));
  const i = areas.findIndex((a) => !done.has(a));
  if (i < 0) return undefined;
  return {
    phase: "area",
    area: areas[i],
    week: i + 1,
    effectiveDate: addDays(cairoDate(launch.rolloutStartedAt), i * 7),
    approvedStoreIds: stores.filter((s) => s.area === areas[i]).map((s) => s.id),
  };
}

export const openChangeList = (launch: Launch) => (launch.setup ?? []).find((s) => s.status === "prepared");

/** IT or the Launch Owner asks Setup to prepare the next change list. */
export function canRequestSetup(user: User, launch: Launch, step: SetupStep | undefined): Allowed {
  if (user.role !== "it_erp" && user.role !== "launch_owner") return { ok: false, why: "IT or the Launch Owner asks the Setup agent." };
  if (!step) return { ok: false, why: "Nothing to set up right now." };
  if (openChangeList(launch)) return { ok: false, why: "A change list is already waiting for IT's approval." };
  if (step.phase === "pilot") {
    const it = launch.packs?.it_erp;
    if (!it || it.status !== "approved" || it.recordVersion !== launch.version) return { ok: false, why: "Approve the IT and ERP pack first; Setup works from it." };
  }
  return { ok: true };
}

/** The guard on every apply: no store outside the approved list, never a control store, no delivery app in the pilot. */
export function checkChangeList(list: SetupChangeList, launch: Launch): string | undefined {
  const allowed = new Set(list.approvedStoreIds);
  const controls = new Set(launch.pilotDesign?.controlStoreIds ?? []);
  for (const c of list.changes) {
    const outside = c.storeIds.filter((s) => !allowed.has(s));
    if (outside.length) return `${c.system} change reaches stores outside the approved plan: ${outside.join(", ")}.`;
    if (list.phase === "pilot" && c.storeIds.some((s) => controls.has(s))) return "The pilot must never turn the item on in a control store.";
    if (list.phase === "pilot" && c.system === "Talabat") return "Delivery apps wait for the Scale decision.";
  }
  return undefined;
}

/** A named IT person approves; the agent then applies it. Not before its date; not on an out-of-date record. */
export function canApproveSetup(user: User, launch: Launch, list: SetupChangeList, today: string): Allowed {
  if (user.role !== "it_erp") return { ok: false, why: "Only IT approves a Setup change list." };
  if (list.status !== "prepared") return { ok: false, why: "This change list isn't waiting for approval." };
  if (list.recordVersion !== launch.version) return { ok: false, why: "The record changed since this list was prepared. Ask Setup again." };
  if (list.phase === "pilot" && launch.stage !== "prepare") return { ok: false, why: "The pilot set-up is applied in Prepare." };
  if (list.phase === "area") {
    if (!ON_MENU.includes(launch.stage)) return { ok: false, why: "The product isn't rolling out." };
    const startsOnDay = ((list.week ?? 1) - 1) * 7;
    if (daysLive(launch, today) < startsOnDay) return { ok: false, why: `Area ${list.area} starts in week ${list.week} (on-menu day ${startsOnDay}).` };
  }
  const bad = checkChangeList(list, launch);
  if (bad) return { ok: false, why: bad };
  return { ok: true };
}

/** Stores where the product is switched on: the pilot stores, plus every rollout area Setup has applied. */
export function liveStoreIds(launch: Launch, stores: Store[], today: string): string[] {
  const ids = new Set<string>(launch.pilotDesign?.testStoreIds ?? []);
  if (launch.setup) {
    for (const s of launch.setup.filter((x) => x.phase === "area" && x.status === "applied")) s.approvedStoreIds.forEach((id) => ids.add(id));
  } else if (ON_MENU.includes(launch.stage)) {
    // Sample launches rolled out before the Setup agent existed: areas follow the one-a-week plan.
    const areas = [...new Set(stores.map((s) => s.area))].sort((a, b) => a - b);
    const weeks = Math.floor(daysLive(launch, today) / 7) + 1;
    for (const s of stores) if (areas.indexOf(s.area) < weeks) ids.add(s.id);
  }
  return [...ids];
}
