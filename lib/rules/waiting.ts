/**
 * "Waiting for you" (milestone 10): every item that needs the viewer's action, worked out from the records.
 * One rule for the list, the header count and the assistant's "What's waiting for me today?", so they always agree.
 *
 * The principle: an item shows only when the same permission rule that guards its button says this person
 * can act (canDecide, canDecidePack, canApproveSetup, ...). So maker ≠ checker, "Finance only" and the
 * other integrity rules carry over: the list can never offer something the data layer would refuse.
 */
import type { GateId, Idea, Launch, User } from "@/lib/types";
import { canDecide, canOverrule, canPropose, canResolveDeadlock, gateChecks, gateTitle, nextGate, roundApprovals, type GateContext } from "@/lib/rules/gates";
import { PACK_APPROVER, PACK_TEAM_LABEL, PACK_TEAMS, canDecidePack, canRedraftPack, packState } from "@/lib/rules/packs";
import { canPickIdea, isPickable } from "@/lib/rules/ideas";
import { canDecideStudio } from "@/lib/rules/studio";
import { canApproveSetup, openChangeList } from "@/lib/rules/setup";
import { FLAG_LABEL, canResolveFlag, openFlags } from "@/lib/rules/guardian";
import { canCompleteCloseOut } from "@/lib/rules/closeout";
import { capacityStatus, canOverrideCapacity } from "@/lib/rules/capacity";
import { canOverrideFinance } from "@/lib/rules/permissions";
import { financeStatus } from "@/lib/agents/finance";
import { AGENT_LABEL, CONFIRMER, GATE_AGENTS, canConfirmAgent, isConfirmed } from "@/lib/rules/spotcheck";

export type WaitingKind =
  | "pack"
  | "pack_changes"
  | "gate_seat"
  | "gate_prep"
  | "ceo_exception"
  | "finance_block"
  | "capacity_block"
  | "agent_confirm"
  | "studio_brief"
  | "council_pick"
  | "setup_list"
  | "guardian_flag"
  | "close_out";

export interface WaitingItem {
  /** Stable for the same item (e.g. "gate_seat:L-002:G2:round-1:quality"), so milestone 11 notifies once. */
  key: string;
  kind: WaitingKind;
  userId: string;
  launchId?: string;
  ideaId?: string;
  /** Short line: "Spice White Mocha (L-001): your decision at Gate 2 · Go-live". */
  title: string;
  /** One line of what to do or why. */
  detail: string;
  /** The exact screen (and card) where the person acts. */
  href: string;
  /** Where the item comes from, for "every number shows its source". */
  source: string;
  /** When it started waiting, if the record knows. */
  since?: string;
}

export interface WaitingWorld {
  launches: Launch[];
  ideas: Idea[];
  ctxFor: (l: Launch) => GateContext;
}

/** Card anchors on the launch page. */
export const LAUNCH_ANCHOR = {
  gates: "gates",
  agents: "agent-checks",
  closeOut: "close-out",
  guardian: "guardian",
  packs: "team-packs",
  setup: "setup",
  studio: "studio",
  finance: "finance",
  capacity: "capacity",
} as const;

const launchHref = (l: Launch, anchor: string) => `/launches/${l.id}#${anchor}`;

/** Earliest open time, for sorting: oldest waits first. */
function bySince(a: WaitingItem, b: WaitingItem): number {
  if (a.since && b.since) return a.since.localeCompare(b.since);
  if (a.since) return -1;
  if (b.since) return 1;
  return a.key.localeCompare(b.key);
}

function gateItems(user: User, l: Launch, ctx: GateContext): WaitingItem[] {
  const out: WaitingItem[] = [];
  for (const st of Object.values(l.gates ?? {})) {
    const g = st.gate as GateId;
    if (st.status !== "in_review" && st.status !== "waiting_exception") continue;
    // A seat to decide. canDecide refuses the owner and the proposer (maker ≠ checker) and seats that already decided.
    if (canDecide(user, l, g).ok) {
      out.push({
        key: `gate_seat:${l.id}:${g}:round-${st.round}:${user.role}`,
        kind: "gate_seat",
        userId: user.id,
        launchId: l.id,
        title: `${l.name} (${l.id}): your decision at ${gateTitle(g)}`,
        detail: st.proposal ? `The owner proposes ${st.proposal.toUpperCase()}. Approve or veto, with a written reason.` : "Approve or veto, with a written reason.",
        href: launchHref(l, LAUNCH_ANCHOR.gates),
        source: `${l.id} ${gateTitle(g)}, round ${st.round}`,
        since: st.proposedAt,
      });
    }
    // A council veto or a deadlock waiting for the CEO. Quality's veto never shows: nobody can overrule it.
    if (st.status === "waiting_exception" && user.role === "ceo") {
      const vetoes = roundApprovals(st).filter((a) => canOverrule(user, a).ok);
      const deadlock = canResolveDeadlock(user, l, g).ok;
      if (vetoes.length || deadlock) {
        out.push({
          key: `ceo_exception:${l.id}:${g}:round-${st.round}`,
          kind: "ceo_exception",
          userId: user.id,
          launchId: l.id,
          title: `${l.name} (${l.id}): ${gateTitle(g)} is with you as an exception`,
          detail: deadlock ? "The council deadlocked for 48 hours. Decide it, with a written reason." : "A council seat vetoed. Overrule it or let it stand, with a written reason.",
          href: launchHref(l, LAUNCH_ANCHOR.gates),
          source: `${l.id} ${gateTitle(g)}, round ${st.round}`,
          since: st.escalatedAt ?? vetoes.map((v) => v.at).sort()[0],
        });
      }
    }
  }
  // The owner's own launch: get it ready for the next gate, or submit it.
  if (user.role === "launch_owner" && l.ownerId === user.id) {
    const g = nextGate(l);
    const st = g && l.gates?.[g];
    if (g && st && (st.status === "not_started" || st.status === "vetoed")) {
      const ready = canPropose(user, l, g, ctx).ok;
      const failing = ready ? 0 : gateChecks(g, l, ctx).filter((c) => !c.ok).length;
      out.push({
        key: `gate_prep:${l.id}:${g}:round-${st.round}`,
        kind: "gate_prep",
        userId: user.id,
        launchId: l.id,
        title: ready ? `${l.name} (${l.id}): ready to submit ${gateTitle(g)}` : `${l.name} (${l.id}): get it ready for ${gateTitle(g)}`,
        detail: ready
          ? "Every check passes. Submit it to the gate."
          : st.status === "vetoed"
            ? `Vetoed last round. Fix the record and resubmit${failing ? ` (${failing} check${failing === 1 ? "" : "s"} still open)` : ""}.`
            : `${failing} check${failing === 1 ? "" : "s"} still open.`,
        href: launchHref(l, LAUNCH_ANCHOR.gates),
        source: `${l.id} ${gateTitle(g)} checks`,
      });
    }
  }
  return out;
}

function packItems(user: User, l: Launch): WaitingItem[] {
  const out: WaitingItem[] = [];
  for (const team of PACK_TEAMS) {
    const p = l.packs?.[team];
    if (!p) continue;
    const s = packState(l, team);
    const label = PACK_TEAM_LABEL[team];
    // The team approves its own pack (canDecidePack refuses the owner and whoever prepared it).
    if (s === "draft" && canDecidePack(user, l, team).ok) {
      out.push({
        key: `pack:${l.id}:${team}:draft-${p.draftNumber}`,
        kind: "pack",
        userId: user.id,
        launchId: l.id,
        title: `${l.name} (${l.id}): approve the ${label} pack`,
        detail: "AI draft from the Brief agent. Approve it, edit it, or ask for changes.",
        href: launchHref(l, LAUNCH_ANCHOR.packs),
        source: `${l.id} ${label} pack, draft ${p.draftNumber}`,
        since: p.generatedAt,
      });
    }
    // The record changed since the draft: the team asks the agent for a new one.
    if (s === "out_of_date" && user.role === PACK_APPROVER[team] && canRedraftPack(user, l, team).ok) {
      out.push({
        key: `pack:${l.id}:${team}:stale-v${l.version}`,
        kind: "pack",
        userId: user.id,
        launchId: l.id,
        title: `${l.name} (${l.id}): redraft the ${label} pack`,
        detail: `The record changed since draft ${p.draftNumber} (version ${p.recordVersion}, now ${l.version}). Ask the agent for a new draft.`,
        href: launchHref(l, LAUNCH_ANCHOR.packs),
        source: `${l.id} ${label} pack, draft ${p.draftNumber}`,
        since: l.updatedAt,
      });
    }
    // The team asked for changes on the owner's pack.
    if (s === "changes_requested" && user.role === "launch_owner" && l.ownerId === user.id && l.stage === "prepare") {
      out.push({
        key: `pack_changes:${l.id}:${team}:draft-${p.draftNumber}`,
        kind: "pack_changes",
        userId: user.id,
        launchId: l.id,
        title: `${l.name} (${l.id}): ${label} asked for changes on its pack`,
        detail: p.note ? `"${p.note}"` : "Update the record or ask the agent for a new draft.",
        href: launchHref(l, LAUNCH_ANCHOR.packs),
        source: `${l.id} ${label} pack, draft ${p.draftNumber}`,
        since: p.decidedAt,
      });
    }
  }
  return out;
}

function agentItems(user: User, l: Launch, ctx: GateContext): WaitingItem[] {
  const out: WaitingItem[] = [];
  // A Finance agent block before Spec lock: Finance only (integrity rule 8).
  if (financeStatus(l.financeCheck) === "block" && !l.lockedAt && canOverrideFinance(user)) {
    out.push({
      key: `finance_block:${l.id}:v${l.financeCheck!.recordVersion}`,
      kind: "finance_block",
      userId: user.id,
      launchId: l.id,
      title: `${l.name} (${l.id}): the Finance agent blocked it`,
      detail: "Review the numbers. Only Finance can override, with a written reason.",
      href: launchHref(l, LAUNCH_ANCHOR.finance),
      source: `${l.id} Finance agent result (version ${l.financeCheck!.recordVersion})`,
      since: l.financeCheck!.checkedAt,
    });
  }
  // An Ops capacity block before Spec lock: Ops Excellence only.
  if (capacityStatus(l.capacityCheck) === "block" && !l.lockedAt && canOverrideCapacity(user)) {
    out.push({
      key: `capacity_block:${l.id}:v${l.capacityCheck!.recordVersion}`,
      kind: "capacity_block",
      userId: user.id,
      launchId: l.id,
      title: `${l.name} (${l.id}): the Ops capacity agent blocked it`,
      detail: "Review the store load. Only Ops Excellence can override, with a written reason.",
      href: launchHref(l, LAUNCH_ANCHOR.capacity),
      source: `${l.id} Ops capacity agent result (version ${l.capacityCheck!.recordVersion})`,
      since: l.capacityCheck!.checkedAt,
    });
  }
  // An agent that dropped below Level 3 needs its owning team to confirm its result before the next gate.
  const g = nextGate(l);
  for (const agent of (g && GATE_AGENTS[g]) || []) {
    const level = ctx.agentLevels?.[agent] ?? 3;
    if (!canConfirmAgent(user, agent, level).ok || isConfirmed(agent, l, ctx.today)) continue;
    out.push({
      key: `agent_confirm:${l.id}:${agent}:v${l.version}`,
      kind: "agent_confirm",
      userId: user.id,
      launchId: l.id,
      title: `${l.name} (${l.id}): confirm the ${AGENT_LABEL[agent] ?? agent} result`,
      detail: `The agent is at Level ${level} after the spot-check, so ${gateTitle(g!)} counts its result only once ${CONFIRMER[agent].replace(/_/g, " ")} confirms it.`,
      href: launchHref(l, LAUNCH_ANCHOR.agents),
      source: "Monthly spot-check levels",
    });
  }
  return out;
}

function rolloutItems(user: User, l: Launch, ctx: GateContext): WaitingItem[] {
  const out: WaitingItem[] = [];
  if (canDecideStudio(user, l).ok) {
    out.push({
      key: `studio_brief:${l.id}:draft-${l.studioBrief!.draftNumber}`,
      kind: "studio_brief",
      userId: user.id,
      launchId: l.id,
      title: `${l.name} (${l.id}): approve the image and video brief`,
      detail: "AI draft from the Studio agent. Approve it or ask for changes.",
      href: launchHref(l, LAUNCH_ANCHOR.studio),
      source: `${l.id} Studio brief, draft ${l.studioBrief!.draftNumber}`,
      since: l.studioBrief!.generatedAt,
    });
  }
  const list = openChangeList(l);
  // Shown once IT can approve it (an area list waits until its week starts).
  if (list && canApproveSetup(user, l, list, ctx.today).ok) {
    out.push({
      key: `setup_list:${l.id}:${list.id}`,
      kind: "setup_list",
      userId: user.id,
      launchId: l.id,
      title: `${l.name} (${l.id}): approve the ${list.phase === "pilot" ? "pilot" : `area ${list.area}`} set-up`,
      detail: `${list.changes.length} change${list.changes.length === 1 ? "" : "s"} prepared by the Setup agent, effective ${list.effectiveDate}. Approve or reject; the agent applies only after you approve.`,
      href: launchHref(l, LAUNCH_ANCHOR.setup),
      source: `${l.id} Setup change list ${list.id} (simulated)`,
      since: list.preparedAt,
    });
  }
  for (const f of openFlags(l)) {
    if (!canResolveFlag(user, l, f.id).ok) continue;
    out.push({
      key: `guardian_flag:${l.id}:${f.id}`,
      kind: "guardian_flag",
      userId: user.id,
      launchId: l.id,
      title: `${l.name} (${l.id}): ${FLAG_LABEL[f.kind].toLowerCase()} at ${f.storeId}`,
      detail: `${f.evidence} Decide what to do and close it with a note.`,
      href: launchHref(l, LAUNCH_ANCHOR.guardian),
      source: f.source,
      since: f.raisedAt,
    });
  }
  for (const t of l.closeOut ?? []) {
    if (!canCompleteCloseOut(user, l, t.key).ok) continue;
    out.push({
      key: `close_out:${l.id}:${t.key}`,
      kind: "close_out",
      userId: user.id,
      launchId: l.id,
      title: `${l.name} (${l.id}): ${t.label.charAt(0).toLowerCase()}${t.label.slice(1)}`,
      detail: `Due ${t.dueDate}. Mark it done when it's finished.`,
      href: launchHref(l, LAUNCH_ANCHOR.closeOut),
      source: `${l.id} close-out tasks`,
    });
  }
  return out;
}

function ideaItems(user: User, ideas: Idea[]): WaitingItem[] {
  return ideas
    .filter((i) => isPickable(i) && canPickIdea(user, i).ok)
    .map((i) => ({
      key: `council_pick:${i.id}:${user.role}`,
      kind: "council_pick" as const,
      userId: user.id,
      ideaId: i.id,
      title: `Idea Inbox: ${i.title}`,
      detail: `Waiting for the monthly council pick${i.scoutCard ? ` (Scout rank ${i.scoutCard.rank}, provisional Tier ${i.scoutCard.provisionalTier})` : ""}.`,
      href: `/ideas#${i.id}`,
      source: `Idea ${i.id}`,
      since: i.submittedAt,
    }));
}

/** Everything waiting for this person, oldest first. The Admin manages users only, so nothing waits for them. */
export function waitingFor(user: User, w: WaitingWorld): WaitingItem[] {
  if (user.role === "admin") return [];
  const items: WaitingItem[] = [];
  for (const l of w.launches) {
    const ctx = w.ctxFor(l);
    items.push(...gateItems(user, l, ctx), ...packItems(user, l), ...agentItems(user, l, ctx), ...rolloutItems(user, l, ctx));
  }
  items.push(...ideaItems(user, w.ideas));
  return items.sort(bySince);
}
