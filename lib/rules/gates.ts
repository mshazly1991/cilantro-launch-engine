/**
 * Gate rules: who sits at each gate, what is checked automatically, and who may decide.
 * Pure functions; the data store calls these and enforces them on every write.
 */
import type {
  Approval,
  GateId,
  GateProposal,
  GateState,
  GateStatus,
  Launch,
  PilotDesign,
  Role,
  Store,
  Tier,
  User,
} from "@/lib/types";
import { financeStatus } from "@/lib/agents/finance";
import { capacityStatus } from "@/lib/rules/capacity";
import { bomCostEgp } from "@/lib/rules/cost";
import { PACK_TEAM_LABEL, PACK_TEAMS, packsWaiting } from "@/lib/rules/packs";
import { CASE_AGAINST_HEADING, EARLY_CALL_DAY, pilotDaysRun } from "@/lib/rules/pilot";
import { daysLive, menuSlots, nextCheckpoint } from "@/lib/rules/portfolio";
import { DEFAULT_NOTICE_WORKING_DAYS, earliestPilotStart, noticeOk } from "@/lib/rules/schedule";
import { AGENT_LABEL, AGENT_LEVELS, CONFIRMER, GATE_AGENTS, isConfirmed, LEVEL_LABEL, needsConfirmation } from "@/lib/rules/spotcheck";

export const GATES: GateId[] = ["G0", "G1", "G2", "G3", "G4"];

export const GATE_NAME: Record<GateId, string> = {
  G0: "Commit to develop",
  G1: "Spec lock",
  G2: "Go-live",
  G3: "Scale, iterate or stop",
  G4: "Keep, fix or kill",
};

/** Short name for the tracker: "Bet", "Gate 1" … "Gate 4". */
export const gateShort = (g: GateId) => (g === "G0" ? "Bet" : `Gate ${g.slice(1)}`);
/** Full name: "Bet decision · Commit to develop", "Gate 1 · Spec lock" … */
export const gateTitle = (g: GateId) => `${g === "G0" ? "Bet decision" : gateShort(g)} · ${GATE_NAME[g]}`;

/** The Launch Council. The Launch Owner presents but never votes; Finance (the person) does not sit on it. */
export const COUNCIL: Role[] = ["ops_excellence", "marcom", "quality"];

/** Seats that must approve. The Launch Owner proposes and never approves (an empty list means the owner's submission decides). */
export function requiredSeats(gate: GateId, tier: Tier): Role[] {
  switch (gate) {
    case "G0":
      // Tier 1: the Launch Owner commits alone. Tier 2: council in writing. Tier 3: council and the CEO.
      return tier === 1 ? [] : tier === 2 ? COUNCIL : [...COUNCIL, "ceo"];
    case "G1":
      return tier === 1 ? ["quality"] : tier === 2 ? COUNCIL : [...COUNCIL, "ceo"];
    case "G2":
      return tier === 3 ? ["ops_excellence", "ceo"] : ["ops_excellence"];
    case "G3":
      return tier === 1 ? ["ops_excellence"] : tier === 2 ? COUNCIL : [...COUNCIL, "ceo"];
    case "G4":
      // Monthly portfolio review by the council; the CEO joins for Tier 3 bets.
      return tier === 3 ? [...COUNCIL, "ceo"] : COUNCIL;
  }
}

/** What the Launch Owner can propose at each gate. */
export const PROPOSALS: Partial<Record<GateId, GateProposal[]>> = {
  G3: ["scale", "iterate", "stop"],
  G4: ["keep", "fix", "kill"],
};

/** Quality's food-safety veto is absolute; the CEO's veto is final. Others escalate to the CEO. */
export const FINAL_VETO_ROLES: Role[] = ["quality", "ceo"];

export const VETO_MEANING: Partial<Record<Role, string>> = {
  quality: "Food safety: absolute, cannot be overruled",
  ops_excellence: "Store capacity and complexity",
  marcom: "Brand",
  ceo: "Final",
};

export function emptyGates(): Record<GateId, GateState> {
  return {
    G0: { gate: "G0", status: "not_started", round: 0, approvals: [] },
    G1: { gate: "G1", status: "not_started", round: 0, approvals: [] },
    G2: { gate: "G2", status: "not_started", round: 0, approvals: [] },
    G3: { gate: "G3", status: "not_started", round: 0, approvals: [] },
    G4: { gate: "G4", status: "not_started", round: 0, approvals: [] },
  };
}

export interface CheckItem {
  label: string;
  ok: boolean;
  detail: string;
}

export interface GateContext {
  others: Launch[];
  stores: Store[];
  maxLivePilotsPerArea: number;
  /** YYYY-MM-DD, for the pilot and on-menu clocks. */
  today: string;
  /** New-item menu slots this quarter (one in, one out). */
  menuSlots: number;
  /** IT's rule: working days of store notice between Gate 1 and the pilot start. */
  noticeWorkingDays?: number;
  /** Current autonomy level per agent, from the monthly spot-check. */
  agentLevels?: Record<string, number>;
}

export const TASTE_LABEL = { good: "Good", rework: "Rework", reject: "Reject" } as const;

export function pilotDesignProblems(pd: PilotDesign | undefined): string[] {
  if (!pd) return ["No pilot design yet"];
  const p: string[] = [];
  if (pd.testStoreIds.length === 0) p.push("no test stores");
  if (pd.controlStoreIds.length === 0) p.push("no control stores");
  if (pd.testStoreIds.some((s) => pd.controlStoreIds.includes(s))) p.push("a store is both test and control");
  if (pd.thresholds.length === 0) p.push("no pass thresholds");
  if (!pd.stopRule.trim()) p.push("no stop rule");
  if (!(pd.durationDays > 0)) p.push("no duration");
  return p;
}

function pilotStores(l: Launch): string[] {
  return l.pilotDesign ? [...l.pilotDesign.testStoreIds, ...l.pilotDesign.controlStoreIds] : [];
}

export function gateChecks(gate: GateId, launch: Launch, ctx: GateContext): CheckItem[] {
  return [...baseChecks(gate, launch, ctx), ...confirmationChecks(gate, launch, ctx)];
}

/** An agent lowered by the spot-check: its result counts only once the owning team confirms it. */
function confirmationChecks(gate: GateId, launch: Launch, ctx: GateContext): CheckItem[] {
  return (GATE_AGENTS[gate] ?? [])
    .filter((a) => needsConfirmation(a, ctx.agentLevels?.[a] ?? AGENT_LEVELS[a] ?? 1))
    .map((a) => {
      const ok = isConfirmed(a, launch, ctx.today);
      return {
        label: `${AGENT_LABEL[a]} result confirmed`,
        ok,
        detail: ok
          ? `Confirmed by ${ROLE_NAME[CONFIRMER[a]]} (agent at ${LEVEL_LABEL[ctx.agentLevels?.[a] ?? 1]})`
          : `Agent lowered to ${LEVEL_LABEL[ctx.agentLevels?.[a] ?? 1]} by the spot-check. ${ROLE_NAME[CONFIRMER[a]]} confirms its result`,
      };
    });
}

const ROLE_NAME: Partial<Record<Role, string>> = {
  quality: "Quality",
  finance: "Finance",
  ops_excellence: "Ops Excellence",
  experiment_lead: "the Experiment Lead",
};

function baseChecks(gate: GateId, launch: Launch, ctx: GateContext): CheckItem[] {
  const spec = launch.spec;
  if (gate === "G0") {
    return [
      { label: "Idea written", ok: spec.description.trim().length > 0, detail: spec.description.trim() ? "Described" : "Add a short description" },
      {
        label: "Target customer named",
        ok: Boolean(spec.targetCustomer?.trim()),
        detail: spec.targetCustomer?.trim() || "Say who it is for",
      },
    ];
  }
  if (gate === "G1") {
    const fin = financeStatus(launch.financeCheck);
    const cap = capacityStatus(launch.capacityCheck);
    const problems = pilotDesignProblems(launch.pilotDesign);
    return [
      {
        label: "Recipe is costed",
        ok: spec.ingredients.length > 0 && bomCostEgp(spec) > 0,
        detail: spec.ingredients.length > 0 ? `${spec.ingredients.length} ingredients` : "No ingredients yet",
      },
      {
        label: "Measurable standards set",
        ok: spec.standards.length > 0,
        detail: spec.standards.length > 0 ? `${spec.standards.length} standards` : "Quality needs at least one",
      },
      {
        label: "Finance agent",
        ok: fin === "pass" || fin === "overridden",
        detail: fin === "pass" ? "Passes" : fin === "overridden" ? "Blocked, overridden by Finance" : "Blocked",
      },
      {
        label: "Ops capacity agent",
        ok: cap === "pass" || cap === "overridden",
        detail: cap === "pass" ? "Passes" : cap === "overridden" ? "Blocked, overridden by Ops Excellence" : "Blocked",
      },
      {
        label: "Taste test passed",
        ok: launch.tasteTest?.result === "good",
        detail: launch.tasteTest
          ? `${TASTE_LABEL[launch.tasteTest.result]} on ${launch.tasteTest.date}${launch.tasteTest.result === "good" ? "" : ". Needs a Good result"}`
          : "Record the Tasting Team's result",
      },
      {
        label: "Customer test recorded",
        ok: Boolean(launch.customerTest),
        detail: launch.customerTest
          ? `${launch.customerTest.score} out of 10 from ${launch.customerTest.people} customers`
          : "Record the customer test score",
      },
      {
        label: "Demand forecast",
        ok: spec.forecastUnitsPerStorePerDay > 0,
        detail: spec.forecastUnitsPerStorePerDay > 0 ? `${spec.forecastUnitsPerStorePerDay} units per store per day` : "Missing",
      },
      {
        label: "Pilot design complete",
        ok: problems.length === 0,
        detail: problems.length === 0 ? "Test and control stores, thresholds and stop rule set" : problems.join(", "),
      },
    ];
  }

  if (gate === "G2") {
    const mine = launch.pilotDesign?.testStoreIds ?? [];
    const mineAll = pilotStores(launch);
    const live = ctx.others.filter((o) => o.stage === "pilot");
    const clashes = live.filter((o) => pilotStores(o).some((s) => mineAll.includes(s)));
    const areaOf = (id: string) => ctx.stores.find((s) => s.id === id)?.area;
    const myAreas = [...new Set(mine.map(areaOf).filter((a): a is number => a !== undefined))];
    const overCap = myAreas.filter((area) => {
      const running = live.filter((o) => (o.pilotDesign?.testStoreIds ?? []).some((s) => areaOf(s) === area)).length;
      return running + 1 > ctx.maxLivePilotsPerArea;
    });
    const waiting = packsWaiting(launch);
    return [
      { label: "Spec locked at Gate 1", ok: Boolean(launch.lockedAt), detail: launch.lockedAt ? "Locked" : "Not locked" },
      {
        label: "Team packs approved",
        ok: waiting.length === 0,
        detail:
          waiting.length === 0
            ? `All ${PACK_TEAMS.length} teams approved their pack`
            : `${PACK_TEAMS.length - waiting.length} of ${PACK_TEAMS.length} approved. Waiting for ${waiting.map((t) => PACK_TEAM_LABEL[t]).join(", ")}`,
      },
      {
        label: "Published on POS and app",
        ok: Boolean(launch.published),
        detail: launch.published
          ? `Setup agent applied it on ${launch.published.channels.join(", ")} for the pilot stores, approved by IT`
          : "The Setup agent prepares the change list from the IT pack; IT approves it",
      },
      noticeCheck(launch, ctx),
      {
        label: "No overlapping pilot",
        ok: clashes.length === 0,
        detail: clashes.length === 0 ? "No other live pilot uses these stores" : `Shares stores with ${clashes.map((c) => c.name).join(", ")}`,
      },
      {
        label: "Pilot capacity per area",
        ok: overCap.length === 0,
        detail:
          overCap.length === 0
            ? `Within ${ctx.maxLivePilotsPerArea} live pilots per area`
            : `Area ${overCap.join(", ")} already at ${ctx.maxLivePilotsPerArea} live pilots`,
      },
    ];
  }

  if (gate === "G3") {
    const days = pilotDaysRun(launch, ctx.today);
    const duration = launch.pilotDesign?.durationDays ?? 14;
    const memo = launch.memo;
    const memoOk = Boolean(memo && memo.pilotDay === days && memo.content.includes(CASE_AGAINST_HEADING));
    return [
      { label: "Pilot is running", ok: launch.stage === "pilot", detail: launch.stage === "pilot" ? "Live" : "Not live" },
      {
        label: "Pilot long enough",
        ok: days >= Math.min(EARLY_CALL_DAY, duration),
        detail: days >= duration ? `Day ${days} of ${duration}: complete` : days >= EARLY_CALL_DAY ? `Day ${days} of ${duration}: early call` : `Day ${days} of ${duration}. Earliest call is day ${EARLY_CALL_DAY}`,
      },
      {
        label: "Decision memo with the case against",
        ok: memoOk,
        detail: !memo
          ? "Not drafted yet"
          : memo.pilotDay !== days
            ? `Written on day ${memo.pilotDay}; the pilot is now on day ${days}. Ask for a new one`
            : `Agent recommends ${memo.recommendation.toUpperCase()}`,
      },
      slotCheck(launch, ctx),
    ];
  }

  if (gate === "G4") {
    const days = daysLive(launch, ctx.today);
    const cp = nextCheckpoint(launch);
    return [
      {
        label: "Review is due",
        ok: cp !== undefined && days >= cp,
        detail: cp === undefined ? "No review left" : days >= cp ? `Day ${days} on the menu: Day-${cp} review` : `Day ${days} on the menu. Day-${cp} review opens in ${cp - days} days`,
      },
    ];
  }

  return [];
}

/** Stores get N working days' notice after Gate 1, unless the owner marked the launch Urgent with a reason. */
function noticeCheck(launch: Launch, ctx: GateContext): CheckItem {
  const days = ctx.noticeWorkingDays ?? DEFAULT_NOTICE_WORKING_DAYS;
  const earliest = earliestPilotStart(launch, days);
  const ok = noticeOk(launch, ctx.today, days);
  return {
    label: `Store notice (${days} working days)`,
    ok,
    detail: launch.urgent
      ? `Marked Urgent: ${launch.urgent.reason}`
      : !earliest
        ? "Starts counting at Gate 1"
        : ok
          ? `Stores told in time. The pilot could start from ${earliest}`
          : `The pilot can start from ${earliest}, or mark it Urgent with a reason`,
  };
}

/** One in, one out: Scale needs a free menu slot. Only blocks when the proposal is SCALE. */
function slotCheck(launch: Launch, ctx: GateContext): CheckItem {
  const slots = menuSlots(ctx.others, ctx.menuSlots);
  const wantsScale = launch.gates?.G3.proposal === "scale" && launch.gates.G3.status !== "not_started";
  return {
    label: "Menu slot for Scale (one in, one out)",
    ok: !(wantsScale && slots.full),
    detail: slots.full
      ? `All ${slots.total} slots used. Scale needs a product killed at Gate 4 first`
      : `${slots.used} of ${slots.total} slots used`,
  };
}

/** The gate this launch is working towards now, if any. */
export function nextGate(launch: Launch): GateId | undefined {
  switch (launch.stage) {
    case "find":
      return "G0";
    case "design":
      return "G1";
    case "prepare":
      return "G2";
    case "pilot":
      return "G3";
    case "rollout":
    case "sustain":
      return nextCheckpoint(launch) !== undefined || launch.gates?.G4.status === "in_review" ? "G4" : undefined;
    default:
      return undefined;
  }
}

export function roundApprovals(state: GateState): Approval[] {
  return state.approvals.filter((a) => a.round === state.round);
}

export type SeatStatus = "approved" | "vetoed" | "overruled" | "pending";

export function seatStatus(state: GateState, role: Role): { status: SeatStatus; approval?: Approval } {
  const a = roundApprovals(state).find((x) => x.role === role);
  if (!a) return { status: "pending" };
  if (a.decision === "approve") return { status: "approved", approval: a };
  return { status: a.overruledBy ? "overruled" : "vetoed", approval: a };
}

/** An overruled veto counts as cleared for that seat. */
export function evaluateGate(state: GateState, seats: Role[], checksOk: boolean): GateStatus {
  if (state.status === "not_started" || state.status === "passed") return state.status;
  const live = roundApprovals(state).filter((a) => !a.overruledBy);
  if (live.some((a) => a.decision === "veto" && FINAL_VETO_ROLES.includes(a.role))) return "vetoed";
  // A CEO deadlock decision clears the council seats, but never Quality's: food safety stays Quality's call.
  const ceo = state.ceoResolution?.round === state.round && state.ceoResolution.decision === "approve";
  if (!ceo && live.some((a) => a.decision === "veto")) return "waiting_exception";
  const allClear = seats.every((r) => {
    const s = seatStatus(state, r).status;
    return s === "approved" || s === "overruled" || (ceo && r !== "quality");
  });
  if (allClear && checksOk) return "passed";
  // Deadlocked council meeting: waits for the CEO (the council can still settle it meanwhile).
  if (!ceo && state.escalatedAt && state.meeting?.round === state.round) return "waiting_exception";
  return "in_review";
}

/** T32: in a written council round (two or more seats), a seat can object; the gate becomes a council meeting. */
export function canObject(user: User, launch: Launch, gate: GateId): Allowed {
  const allowed = canDecide(user, launch, gate);
  if (!allowed.ok) return allowed;
  const state = launch.gates![gate];
  if (state.status !== "in_review") return { ok: false, why: "Only an open written round can turn into a meeting." };
  if (requiredSeats(gate, launch.tier).length < 2) return { ok: false, why: "A single-seat gate has no council to meet." };
  if (state.meeting?.round === state.round) return { ok: false, why: "A council meeting is already called for this round." };
  return { ok: true };
}

/** T33: after 48 hours of deadlock the CEO decides. */
export function canResolveDeadlock(user: User, launch: Launch, gate: GateId): Allowed {
  if (user.role !== "ceo") return { ok: false, why: "Only the CEO decides a deadlock." };
  const state = launch.gates?.[gate];
  if (!state?.escalatedAt || state.meeting?.round !== state.round || state.status !== "waiting_exception") {
    return { ok: false, why: "There is no deadlock waiting for the CEO." };
  }
  if (state.ceoResolution?.round === state.round) return { ok: false, why: "Already decided." };
  return { ok: true };
}

export interface Allowed {
  ok: boolean;
  why?: string;
}

export function canPropose(user: User, launch: Launch, gate: GateId, ctx: GateContext): Allowed {
  if (user.role !== "launch_owner") return { ok: false, why: "Only a Launch Owner submits a gate." };
  if (nextGate(launch) !== gate) return { ok: false, why: "This launch isn't at this gate." };
  const state = launch.gates?.[gate];
  if (state && (state.status === "in_review" || state.status === "waiting_exception" || state.status === "passed")) {
    return { ok: false, why: "Already under review or passed." };
  }
  const failing = gateChecks(gate, launch, ctx).filter((c) => !c.ok);
  if (failing.length > 0) return { ok: false, why: `Fix first: ${failing.map((c) => c.label).join(", ")}.` };
  return { ok: true };
}

export function canDecide(user: User, launch: Launch, gate: GateId): Allowed {
  const state = launch.gates?.[gate];
  if (!state || (state.status !== "in_review" && state.status !== "waiting_exception")) {
    return { ok: false, why: "This gate isn't open for decisions." };
  }
  if (!requiredSeats(gate, launch.tier).includes(user.role)) return { ok: false, why: "You don't sit at this gate." };
  // Integrity rule 1: maker ≠ checker.
  if (user.id === launch.ownerId || user.id === state.proposedBy) {
    return { ok: false, why: "You prepared this, so you can't approve it (maker ≠ checker)." };
  }
  if (roundApprovals(state).some((a) => a.userId === user.id || a.role === user.role)) {
    return { ok: false, why: "Your seat has already decided in this round." };
  }
  if (state.ceoResolution?.round === state.round && user.role !== "quality") {
    return { ok: false, why: "The CEO decided this deadlock. Only Quality's food-safety sign-off is still open." };
  }
  return { ok: true };
}

export function canOverrule(user: User, approval: Approval): Allowed {
  if (user.role !== "ceo") return { ok: false, why: "Only the CEO resolves exceptions." };
  if (approval.decision !== "veto") return { ok: false, why: "Nothing to overrule." };
  if (approval.overruledBy) return { ok: false, why: "Already overruled." };
  if (approval.role === "quality") return { ok: false, why: "Quality's food-safety veto is absolute. Nobody can overrule it." };
  if (FINAL_VETO_ROLES.includes(approval.role)) return { ok: false, why: "This veto is final." };
  return { ok: true };
}

/**
 * Integrity rule 2: pilot targets, stores and stop rule freeze at Gate 1 and stay frozen through Iterate.
 * Before lock: Launch Owner or Experiment Lead. After lock: CEO only, with a logged reason.
 */
export function thresholdsLocked(launch: Launch): boolean {
  return Boolean(launch.lockedAt || launch.thresholdsLockedAt);
}

export function pilotDesignAccess(user: User, launch: Launch): "edit" | "edit_with_reason" | "none" {
  if (!thresholdsLocked(launch)) return user.role === "launch_owner" || user.role === "experiment_lead" ? "edit" : "none";
  return user.role === "ceo" ? "edit_with_reason" : "none";
}
