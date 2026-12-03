/**
 * MVP data store: one JSON file (data/db.json), seeded from seed/launches.json.
 * Server-only. Supabase replaces this module later with the same function signatures.
 */
import fs from "node:fs";
import path from "node:path";
import seedFile from "@/seed/launches.json";
import type {
  AuditEvent,
  Category,
  CategoryLimits,
  CloseOutTask,
  Launch,
  Limits,
  QuarterLimits,
  Role,
  Spec,
  SpotCheck,
  Store,
  User,
} from "@/lib/types";
import { canObject, canResolveDeadlock, TASTE_LABEL } from "@/lib/rules/gates";
import { canMarkUrgent, canRecordTests } from "@/lib/rules/permissions";
import { pilotDaysRun } from "@/lib/rules/pilot";
import { deadlockDue, reminderDue, DEADLOCK_HOURS, WRITTEN_WINDOW_HOURS, writtenWindowDue } from "@/lib/rules/schedule";
import { suggestControlStores } from "@/lib/rules/controls";
import { canEditRule, RULES, ruleValue, type RuleKey } from "@/lib/rules/rulebook";
import {
  AGENT_LABEL,
  agentLevel,
  canConfirmAgent,
  canSpotCheck,
  confirmationBasis,
  isConfirmed,
  LEVEL_LABEL,
  monthlySample,
} from "@/lib/rules/spotcheck";
import { budgetInput, quarterOf, spendAtLock } from "@/lib/rules/budget";
import { cairoDate } from "@/lib/rules/dates";
import { egp } from "@/lib/format";
import { canOverrideCapacity, capacitySignature, DEFAULT_MAX_PREP_SECONDS, runCapacityCheck } from "@/lib/rules/capacity";
import { canCompleteCloseOut, canConfirmEarlyStop, closeOutTasks } from "@/lib/rules/closeout";
import { canManageUsers } from "@/lib/rules/permissions";
import { computeTier } from "@/lib/rules/tier";
import { failingReasons, overrideStillApplies, runFinanceCheck } from "@/lib/agents/finance";
import {
  canDecide,
  canOverrule,
  canPropose,
  emptyGates,
  evaluateGate,
  gateChecks,
  gateTitle,
  PROPOSALS,
  pilotDesignAccess,
  requiredSeats,
  seatStatus,
  thresholdsLocked,
  type GateContext,
} from "@/lib/rules/gates";
import type { GateId, GateProposal, PackTeam, PilotDesign } from "@/lib/types";
import { canDecidePack, canEditPack, canGeneratePacks, canRedraftPack, PACK_TEAM_LABEL, teamsToDraft } from "@/lib/rules/packs";
import { draftPack, type BriefFacts, type PackDraft } from "@/lib/agents/brief";
import { buildReadout, canAdvanceClock, canRequestMemo, todayIso, type Readout } from "@/lib/rules/pilot";
import { draftMemo } from "@/lib/agents/readout";
import {
  assessOnMenu,
  canAdvanceLiveClock,
  daysLive,
  ON_MENU,
  menuSlots,
  nextCheckpoint,
  type MenuAssessment,
  type MenuSlots as MenuSlotsInfo,
} from "@/lib/rules/portfolio";
import type { MenuDecision } from "@/lib/types";
import type { Idea, IdeaSource } from "@/lib/types";
import {
  canCloseCouncil,
  canPickIdea,
  canResearchIdea,
  canSubmitIdea,
  councilMonthOf,
  isPickable,
  portfolioPrompts,
  sketchSpec,
  validatePick,
  type PickInput,
} from "@/lib/rules/ideas";
import { buildCard, polishWhyNow, rankCards } from "@/lib/agents/scout";
import { budgetUsedEgp } from "@/lib/rules/budget";
import { canEditSpec } from "@/lib/rules/permissions";
import { draftFormulation } from "@/lib/agents/formulator";
import { draftForecast } from "@/lib/agents/forecaster";
import { loadSources } from "@/lib/sources/load";
import { matchPersona } from "@/lib/sources";
import {
  forecastResearchRequest,
  ideaResearchRequest,
  recipeResearchRequest,
  searchWebWithClaude,
  toFindings,
  type SearchReply,
  type SearchRequest,
  type SearchWeb,
} from "@/lib/agents/research";
import { aiConnected } from "@/lib/agents/claude";
import type { WebResearch } from "@/lib/types";
import { draftStudio } from "@/lib/agents/studio";
import { answer, findLaunch as findLaunchForQuestion, type AssistantAnswer, type AssistantDeps } from "@/lib/agents/assistant";
import { spentOn, toAiUsage, usd } from "@/lib/rules/aiCost";
import { waitingFor, type WaitingItem } from "@/lib/rules/waiting";
import { approvedMarcomPack, canDecideStudio, canRequestStudio } from "@/lib/rules/studio";
import { canApproveSetup, canRequestSetup, liveStoreIds, nextSetupStep, SETUP_SOURCE } from "@/lib/rules/setup";
import { prepareChangeList } from "@/lib/agents/setup";
import { scanDay } from "@/lib/agents/guardian";
import { canResolveFlag, FLAG_LABEL, flagDeciders, openFlags } from "@/lib/rules/guardian";
import type { GuardianFlag, SetupChangeList } from "@/lib/types";
import { answerFromPack, type CopilotAnswer } from "@/lib/agents/copilot";
import { approvedTrainingPack, canAskCopilot } from "@/lib/rules/copilot";

interface Db {
  ideas?: Idea[];
  launches: Launch[];
  stores: Store[];
  users: User[];
  limits: Limits;
  audit: AuditEvent[];
  spotChecks?: SpotCheck[];
  /** The quarter the launch budgets were last checked for. */
  budgetQuarter?: string;
}

type SeedLaunch = Omit<Launch, "tier" | "tierReasons" | "version" | "createdAt" | "updatedAt" | "ideaId">;
type SeedIdea = Pick<Idea, "id" | "title" | "category" | "source" | "evidence" | "submittedBy" | "priceEgp" | "needs">;
interface SeedFile {
  limits: Record<Category, CategoryLimits> & { quarter: QuarterLimits };
  stores: Store[];
  users: User[];
  launches: SeedLaunch[];
  ideas?: SeedIdea[];
}

export const SAMPLE_PICK_REASON = "Sample data: picked before the Idea Inbox existed";

/** A picked idea for a launch that existed before the Idea Inbox (sample data, or a saved file from before milestone 7). */
function seedIdeaFor(l: Launch, id: string, at: string): Idea {
  return {
    id,
    title: l.name,
    category: l.category,
    kind: "submitted",
    source: "portfolio_gap",
    evidence: l.spec.description,
    priceEgp: l.spec.proposedPriceEgp,
    submittedBy: l.ownerId,
    submittedAt: at,
    status: "picked",
    councilMonth: councilMonthOf(at),
    pick: { ownerId: l.ownerId, reason: SAMPLE_PICK_REASON, decidedBy: "system", role: "ceo", at, budgetLeftEgp: 0, freeMenuSlots: 0 },
    launchId: l.id,
  };
}

const ideaNumber = (id: string) => Number(id.replace(/\D/g, "")) || 0;
const nextIdeaId = (ideas: Idea[]) => `I-${String(ideas.reduce((m, i) => Math.max(m, ideaNumber(i.id)), 0) + 1).padStart(3, "0")}`;

/** Sample launches that hadn't reached their bet decision start in Design: the council's pick is Gate 0. */
function pickedIntoDesign(l: Launch, at: string) {
  if (l.stage !== "find") return false;
  l.stage = "design";
  if (l.gates) {
    l.gates.G0.status = "passed";
    l.gates.G0.decidedAt = at;
  }
  return true;
}

const DB_PATH = path.join(process.cwd(), "data", "db.json");
const g = globalThis as unknown as { __launchDb?: Db };

const nowIso = () => new Date().toISOString();
const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/** Every entry records the actor's role at the time (a person's role, or "agent" / "system"). */
function event(e: Omit<AuditEvent, "id" | "at">, at = nowIso()): AuditEvent {
  const role: AuditEvent["role"] = e.actor.startsWith("user:")
    ? g.__launchDb?.users.find((u) => `user:${u.id}` === e.actor)?.role ?? (seedFile as unknown as SeedFile).users.find((u) => `user:${u.id}` === e.actor)?.role
    : e.actor.startsWith("agent:")
      ? "agent"
      : "system";
  return { id: newId("ev"), at, role, ...e };
}

function fromSeed(): Db {
  const seed = seedFile as unknown as SeedFile;
  const { quarter, ...categories } = seed.limits;
  const limits: Limits = { categories: categories as Record<Category, CategoryLimits>, quarter };
  const at = nowIso();
  const audit: AuditEvent[] = [];
  const ideas: Idea[] = [];
  const launches = seed.launches.map((s) => {
    const t = computeTier(s.spec, limits.categories[s.category]);
    const ideaId = `I-${String(ideaNumber(s.id)).padStart(3, "0")}`;
    const launch: Launch = { ...s, ideaId, tier: t.tier, tierReasons: t.reasons, version: 1, createdAt: at, updatedAt: at };
    pickedIntoDesign(launch, at);
    ideas.push(seedIdeaFor(launch, ideaId, at));
    audit.push(event({ actor: "system", action: "Loaded from sample data", launchId: s.id, ideaId, recordVersion: 1, details: `Linked to idea ${ideaId} (${SAMPLE_PICK_REASON.toLowerCase()}).` }, at));
    audit.push(
      event(
        { actor: "agent:tiering", action: `Set tier ${t.tier}`, launchId: s.id, recordVersion: 1, details: t.reasons.join("; ") },
        at,
      ),
    );
    return launch;
  });
  for (const s of seed.ideas ?? []) {
    ideas.push({ ...s, kind: "submitted", submittedAt: at, status: "open" });
    audit.push(event({ actor: `user:${s.submittedBy}`, action: "Submitted an idea", ideaId: s.id, details: `${s.title} (sample data)` }, at));
  }
  const d: Db = { ideas, launches, stores: seed.stores, users: seed.users, limits, audit };
  for (const l of launches) {
    refreshFinance(d, l);
    refreshCapacity(d, l);
  }
  scoutIdeas(d);
  return d;
}

function save(db: Db) {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

function db(): Db {
  let loaded = g.__launchDb;
  if (!loaded) {
    if (fs.existsSync(DB_PATH)) {
      loaded = JSON.parse(fs.readFileSync(DB_PATH, "utf8")) as Db;
    } else {
      loaded = fromSeed();
      save(loaded);
    }
    g.__launchDb = loaded;
  }
  // Upgrade data saved by earlier milestones: Finance checks (M2) and gates (M3).
  let changed = false;
  for (const l of loaded.launches) {
    // Budget check (open items): launches not yet locked get the Finance agent's budget line.
    const needsBudget = !l.lockedAt && (l.stage === "find" || l.stage === "design") && !l.financeCheck?.items.some((i) => i.label === "Launch budget");
    if (!l.financeCheck || needsBudget) {
      refreshFinance(loaded, l);
      changed = true;
    }
    if (!l.gates) {
      initGates(loaded, l);
      changed = true;
    }
    // Spec alignment: bet decision (G0), Ops capacity agent, separate threshold lock.
    if (!l.gates!.G0) {
      l.gates!.G0 = { gate: "G0", status: l.stage === "find" ? "not_started" : "passed", round: 0, approvals: [] };
      changed = true;
    }
    if (!l.capacityCheck) {
      refreshCapacity(loaded, l);
      changed = true;
    }
    if (l.lockedAt && !l.thresholdsLockedAt) {
      l.thresholdsLockedAt = l.lockedAt;
      changed = true;
    }
  }
  // Milestone 7: every launch comes from a picked idea. Data saved before the Idea Inbox gets linked seed ideas, logged once.
  if (!loaded.ideas || loaded.launches.some((l) => !l.ideaId)) {
    const at = nowIso();
    loaded.ideas = loaded.ideas ?? [];
    const linked: string[] = [];
    for (const l of loaded.launches) {
      if (l.ideaId) continue;
      const id = nextIdeaId(loaded.ideas);
      loaded.ideas.push(seedIdeaFor(l, id, at));
      l.ideaId = id;
      const moved = pickedIntoDesign(l, at);
      linked.push(`${l.id} → ${id}${moved ? " (moved to Design: the pick is its bet decision)" : ""}`);
    }
    const known = new Set(loaded.ideas.map((i) => i.title));
    for (const s of (seedFile as unknown as SeedFile).ideas ?? []) {
      if (known.has(s.title)) continue;
      loaded.ideas.push({ ...s, id: nextIdeaId(loaded.ideas), kind: "submitted", submittedAt: at, status: "open" });
    }
    loaded.audit.push(
      event({
        actor: "system",
        action: "Upgraded to the Idea Inbox",
        details: `Every launch now comes from a picked idea. ${SAMPLE_PICK_REASON}. ${linked.join("; ") || "No launches to link"}.`,
      }),
    );
    scoutIdeas(loaded);
    changed = true;
  }
  // A new quarter (or data saved before budget spends were recorded): the budget resets, so re-check open launches.
  const quarter = quarterOf(todayIso());
  if (loaded.budgetQuarter !== quarter) {
    loaded.budgetQuarter = quarter;
    recheckBudgets(loaded);
    changed = true;
  }
  if (changed) save(loaded);
  return loaded;
}

/** Launches already past Gate 2 in the sample data get their gate history and lock. */
function initGates(d: Db, l: Launch) {
  l.gates = emptyGates();
  if (l.stage !== "find") {
    l.gates.G0.status = "passed";
    l.gates.G0.decidedAt = l.createdAt;
  }
  if (["pilot", "rollout", "sustain"].includes(l.stage)) {
    const onMenu = l.stage !== "pilot";
    l.lockedAt = l.lockedAt ?? l.createdAt;
    l.thresholdsLockedAt = l.lockedAt;
    for (const g of onMenu ? (["G1", "G2", "G3"] as const) : (["G1", "G2"] as const)) {
      l.gates[g].status = "passed";
      l.gates[g].decidedAt = l.createdAt;
      if (g === "G3") l.gates.G3.proposal = "scale";
    }
    d.audit.push(
      event({
        actor: "system",
        action: onMenu ? "Gates 1 to 3 already passed" : "Gates 1 and 2 already passed",
        launchId: l.id,
        recordVersion: l.version,
        details: "Loaded from sample data. Spec and pilot targets are locked.",
      }),
    );
  }
}

// ---------- reads ----------

export const listLaunches = (): Launch[] => db().launches;
export const getLaunch = (id: string): Launch | undefined => db().launches.find((l) => l.id === id);
export const listUsers = (): User[] => db().users;
export const getUser = (id: string): User | undefined => db().users.find((u) => u.id === id);
export const getLimits = (): Limits => db().limits;
export const getBand = (c: Category): CategoryLimits => db().limits.categories[c];
export const listStores = (): Store[] => db().stores;

/** Newest first. */
export function listAudit(launchId?: string): AuditEvent[] {
  const all = db().audit.filter((e) => !launchId || e.launchId === launchId);
  return [...all].reverse();
}

export function actorName(actor: string): string {
  if (actor === "system") return "System";
  if (actor.startsWith("agent:")) return `${actor.slice(6)} agent`.replace(/^./, (c) => c.toUpperCase());
  if (actor.startsWith("user:")) return getUser(actor.slice(5))?.name ?? actor;
  return actor;
}

// ---------- writes (every write is logged) ----------

function retier(d: Db, launch: Launch) {
  const before = launch.tier;
  const t = computeTier(launch.spec, d.limits.categories[launch.category]);
  launch.tier = t.tier;
  launch.tierReasons = t.reasons;
  if (t.tier !== before) {
    d.audit.push(
      event({
        actor: "agent:tiering",
        action: `Tier changed ${before} → ${t.tier}`,
        launchId: launch.id,
        recordVersion: launch.version,
        details: t.reasons.join("; "),
      }),
    );
  }
}

/**
 * Finance agent run. Logs when the result changes, and lapses an override when the
 * numbers it was granted for have moved.
 */
function refreshFinance(d: Db, launch: Launch) {
  const prev = launch.financeCheck;
  const budget = budgetInput(
    launch,
    d.launches.filter((l) => l.id !== launch.id),
    ruleValue(d.limits.quarter, "launchBudgetEgp"),
    todayIso(),
  );
  const next = runFinanceCheck(launch.spec, d.limits.categories[launch.category], budget);
  const keepOverride = overrideStillApplies(prev?.override, next);

  if (prev?.override && !keepOverride) {
    d.audit.push(
      event({
        actor: "agent:finance",
        action: "Finance override no longer applies",
        launchId: launch.id,
        recordVersion: launch.version,
        details: next.result === "pass" ? "The launch now passes on its own" : "Price or margin changed since the override",
      }),
    );
  }
  if (
    !prev ||
    prev.result !== next.result ||
    prev.marginPct !== next.marginPct ||
    prev.priceEgp !== next.priceEgp ||
    (next.result === "block" && failingReasons(prev) !== failingReasons(next))
  ) {
    d.audit.push(
      event({
        actor: "agent:finance",
        action: next.result === "pass" ? "Finance check passed" : "Finance check blocked",
        launchId: launch.id,
        recordVersion: launch.version,
        details: next.result === "pass" ? `Margin ${next.marginPct}%, price ${next.priceEgp} EGP` : failingReasons(next),
      }),
    );
  }
  launch.financeCheck = {
    ...next,
    checkedAt: nowIso(),
    recordVersion: launch.version,
    override: keepOverride ? prev?.override : undefined,
  };
}

const maxPrep = (d: Db) => d.limits.quarter.maxPrepSeconds ?? DEFAULT_MAX_PREP_SECONDS;

/** Ops capacity agent run. Logs when the result changes; an override lapses when prep time or equipment moves. */
function refreshCapacity(d: Db, launch: Launch) {
  const prev = launch.capacityCheck;
  const next = runCapacityCheck(launch.spec, maxPrep(d));
  const sig = capacitySignature(launch.spec);
  const keep = prev?.override && next.result === "block" && prev.override.signature === sig ? prev.override : undefined;
  if (prev?.override && !keep) {
    d.audit.push(
      event({
        actor: "agent:capacity",
        action: "Ops capacity override no longer applies",
        launchId: launch.id,
        recordVersion: launch.version,
        details: next.result === "pass" ? "The launch now passes on its own" : "Prep time or equipment changed since the override",
      }),
    );
  }
  const summary = (c: { items: { ok: boolean; label: string; detail: string }[] }) =>
    c.items.filter((i) => !i.ok).map((i) => `${i.label}: ${i.detail}`).join("; ");
  if (!prev || prev.result !== next.result || summary(prev) !== summary(next)) {
    d.audit.push(
      event({
        actor: "agent:capacity",
        action: next.result === "pass" ? "Ops capacity check passed" : "Ops capacity check blocked",
        launchId: launch.id,
        recordVersion: launch.version,
        details: next.result === "pass" ? `Prep ${launch.spec.prepSeconds ?? 0} seconds, no new equipment` : summary(next),
      }),
    );
  }
  launch.capacityCheck = { ...next, recordVersion: launch.version, checkedAt: nowIso(), override: keep };
}

/** Integrity rule 8: only an Ops Excellence person overrides the Ops capacity agent, with a reason. */
export function overrideCapacity(launchId: string, user: User, reason: string): Launch {
  const d = db();
  const launch = d.launches.find((l) => l.id === launchId);
  if (!launch) throw new Error(`Launch ${launchId} not found`);
  if (!canOverrideCapacity(user)) throw new Error("Only Ops Excellence can override an Ops capacity block.");
  const check = launch.capacityCheck;
  if (!check || check.result !== "block") throw new Error("There is no capacity block to override.");
  if (check.override) throw new Error("This block is already overridden.");
  if (reason.trim().length < 10) throw new Error("Write a reason of at least 10 characters.");
  check.override = { userId: user.id, reason: reason.trim(), at: nowIso(), recordVersion: launch.version, signature: capacitySignature(launch.spec) };
  d.audit.push(
    event({
      actor: `user:${user.id}`,
      action: "Overrode Ops capacity block",
      launchId,
      recordVersion: launch.version,
      details: check.items.filter((i) => !i.ok).map((i) => `${i.label}: ${i.detail}`).join("; "),
      reason: reason.trim(),
    }),
  );
  save(d);
  return launch;
}

/** Finance person overrides a Finance agent block. Permission is checked by the caller. */
export function overrideFinance(launchId: string, user: User, reason: string): Launch {
  const d = db();
  const launch = d.launches.find((l) => l.id === launchId);
  if (!launch) throw new Error(`Launch ${launchId} not found`);
  const check = launch.financeCheck;
  if (!check || check.result !== "block") throw new Error("There is no Finance block to override.");
  if (check.override) throw new Error("This block is already overridden.");
  check.override = {
    userId: user.id,
    reason,
    at: nowIso(),
    recordVersion: launch.version,
    marginPct: check.marginPct,
    priceEgp: check.priceEgp,
    launchCostEgp: check.launchCostEgp,
    blockedItems: check.items.filter((i) => !i.ok).map((i) => i.label),
  };
  d.audit.push(
    event({
      actor: `user:${user.id}`,
      action: "Overrode Finance block",
      launchId,
      recordVersion: launch.version,
      details: failingReasons(check),
      reason,
    }),
  );
  save(d);
  return launch;
}

/** Finance changes a category's limits; every launch is re-tiered and re-checked. */
export function updateCategoryLimits(user: User, category: Category, next: CategoryLimits) {
  const d = db();
  const prev = d.limits.categories[category];
  d.limits.categories[category] = next;
  d.audit.push(
    event({
      actor: `user:${user.id}`,
      action: "Changed Finance limits",
      details: `${category}: minimum margin ${prev.minMarginPct}% → ${next.minMarginPct}%, price band ${prev.priceBandMinEgp}–${prev.priceBandMaxEgp} → ${next.priceBandMinEgp}–${next.priceBandMaxEgp} EGP`,
    }),
  );
  for (const l of d.launches.filter((x) => x.category === category)) {
    retier(d, l);
    refreshFinance(d, l);
  }
  save(d);
}

/**
 * Apply a change to a launch's spec, bump the version, re-run tiering and log it.
 * `change` returns a short description of what changed for the audit log.
 */
export function mutateLaunch(launchId: string, user: User, action: string, change: (l: Launch) => string): Launch {
  return applyChange(launchId, user, action, change, {});
}

function applyChange(
  launchId: string,
  user: User,
  action: string,
  change: (l: Launch) => string,
  opts: { allowLocked?: boolean; reason?: string },
): Launch {
  const d = db();
  const launch = d.launches.find((l) => l.id === launchId);
  if (!launch) throw new Error(`Launch ${launchId} not found`);
  if (user.role === "admin") throw new Error("The Admin manages users and roles, never launch data.");
  // Integrity rule 2: the record is frozen after Spec lock (enforced here, not only in the UI).
  if (launch.lockedAt && !opts.allowLocked) throw new Error("This record is locked at Spec lock.");
  const details = change(launch);
  launch.version += 1;
  launch.updatedAt = nowIso();
  d.audit.push(event({ actor: `user:${user.id}`, action, launchId, recordVersion: launch.version, details, reason: opts.reason }));
  retier(d, launch);
  refreshFinance(d, launch);
  refreshCapacity(d, launch);

  // Any change to the record restarts an open bet or Gate 1 review: approvals were given for the old version.
  for (const gid of ["G0", "G1"] as const) {
    const st = launch.gates?.[gid];
    if (st && (st.status === "in_review" || st.status === "vetoed" || st.status === "waiting_exception")) {
      st.status = "not_started";
      d.audit.push(
        event({
          actor: "system",
          action: `${gateTitle(gid)} review restarted`,
          launchId,
          recordVersion: launch.version,
          details: "The record changed, so earlier decisions no longer apply. The Launch Owner resubmits.",
        }),
      );
    }
  }
  save(d);
  return launch;
}

// ---------- pilot design (frozen at Gate 1) ----------

export function updatePilotDesign(
  launchId: string,
  user: User,
  action: string,
  change: (pd: PilotDesign) => string,
  reason?: string,
): Launch {
  const launch = getLaunch(launchId);
  if (!launch) throw new Error(`Launch ${launchId} not found`);
  const access = pilotDesignAccess(user, launch);
  if (access === "none") {
    throw new Error(
      thresholdsLocked(launch)
        ? "Pilot targets are locked at Spec lock. Only the CEO can change them, with a reason."
        : "Only a Launch Owner or the Experiment Lead edits the pilot design.",
    );
  }
  if (access === "edit_with_reason" && (!reason || reason.trim().length < 10)) {
    throw new Error("Changing locked pilot targets needs a reason of at least 10 characters.");
  }
  return applyChange(
    launchId,
    user,
    access === "edit_with_reason" ? `${action} after Spec lock (CEO override)` : action,
    (l) => {
      l.pilotDesign ??= { testStoreIds: [], controlStoreIds: [], startDate: "", durationDays: 14, thresholds: [], stopRule: "" };
      return change(l.pilotDesign);
    },
    { allowLocked: access === "edit_with_reason", reason: access === "edit_with_reason" ? reason : undefined },
  );
}

// ---------- gates ----------

function gateCtx(d: Db, launch: Launch): GateContext {
  return {
    others: d.launches.filter((l) => l.id !== launch.id),
    stores: d.stores,
    maxLivePilotsPerArea: d.limits.quarter.maxLivePilotsPerArea,
    today: todayIso(),
    menuSlots: d.limits.quarter.menuSlots,
    noticeWorkingDays: ruleValue(d.limits.quarter, "noticeWorkingDays"),
    agentLevels: Object.fromEntries(Object.keys(AGENT_LABEL).map((a) => [a, agentLevel(a, d.spotChecks ?? [])])),
  };
}

/** The budget moved (a launch locked, or Finance changed the budget): re-check launches not yet locked. */
function recheckBudgets(d: Db) {
  for (const l of d.launches) if (!l.lockedAt && (l.stage === "find" || l.stage === "design")) refreshFinance(d, l);
}

export function getGateContext(launchId: string): GateContext {
  const d = db();
  const launch = d.launches.find((l) => l.id === launchId);
  if (!launch) throw new Error(`Launch ${launchId} not found`);
  return gateCtx(d, launch);
}

function findLaunch(d: Db, launchId: string): Launch & { gates: NonNullable<Launch["gates"]> } {
  const launch = d.launches.find((l) => l.id === launchId);
  if (!launch) throw new Error(`Launch ${launchId} not found`);
  launch.gates ??= emptyGates();
  return launch as Launch & { gates: NonNullable<Launch["gates"]> };
}

const gateLabel = gateTitle;

export function proposeGate(launchId: string, user: User, gate: GateId, proposal?: GateProposal, reason?: string) {
  const d = db();
  const launch = findLaunch(d, launchId);
  const ctx = gateCtx(d, launch);
  const allowed = canPropose(user, launch, gate, ctx);
  if (!allowed.ok) throw new Error(allowed.why);
  const options = PROPOSALS[gate];
  if (options) {
    if (!proposal || !options.includes(proposal)) throw new Error(`Choose ${options.join(", ")}.`);
    if (!reason || reason.trim().length < 10) throw new Error("Give a reason of at least 10 characters.");
  } else if (proposal) {
    throw new Error("This gate takes no proposal.");
  }
  // One in, one out: a Scale needs a free menu slot (enforced here, not only shown).
  if (gate === "G3" && proposal === "scale" && menuSlots(ctx.others, ctx.menuSlots).full) {
    throw new Error(`All ${ctx.menuSlots} menu slots are used. One in, one out: a product must be killed at Gate 4 before this one can scale.`);
  }
  const st = launch.gates[gate];
  st.round += 1;
  st.status = "in_review";
  st.proposedBy = user.id;
  st.proposedAt = nowIso();
  st.proposal = proposal;
  st.proposalReason = reason?.trim();
  st.decidedAt = undefined;
  st.escalatedAt = undefined;
  const seats = requiredSeats(gate, launch.tier);
  d.audit.push(
    event({
      actor: `user:${user.id}`,
      action: `Submitted ${gateLabel(gate)}${proposal ? `: proposes ${proposal.toUpperCase()}` : ""}`,
      launchId,
      recordVersion: launch.version,
      details: `Round ${st.round}. Needs: ${seats.join(", ")}`,
      reason: st.proposalReason,
    }),
  );
  settleGate(d, launch, gate);
  save(d);
}

export function decideGate(launchId: string, user: User, gate: GateId, decision: "approve" | "veto", reason: string) {
  const d = db();
  const launch = findLaunch(d, launchId);
  const allowed = canDecide(user, launch, gate);
  if (!allowed.ok) throw new Error(allowed.why);
  const why = reason.trim();
  if (decision === "veto" && why.length < 10) throw new Error("A veto needs a reason of at least 10 characters.");
  const st = launch.gates[gate];
  st.approvals.push({
    id: newId("ap"),
    round: st.round,
    userId: user.id,
    role: user.role,
    decision,
    reason: why,
    recordVersion: launch.version,
    at: nowIso(),
  });
  d.audit.push(
    event({
      actor: `user:${user.id}`,
      action: `${decision === "approve" ? "Approved" : "Vetoed"} ${gateLabel(gate)}`,
      launchId,
      recordVersion: launch.version,
      details: `Round ${st.round}`,
      reason: why || undefined,
    }),
  );
  settleGate(d, launch, gate);
  save(d);
}

export function overruleVeto(launchId: string, user: User, gate: GateId, approvalId: string, reason: string) {
  const d = db();
  const launch = findLaunch(d, launchId);
  const st = launch.gates[gate];
  const approval = st.approvals.find((a) => a.id === approvalId && a.round === st.round);
  if (!approval) throw new Error("Veto not found.");
  const allowed = canOverrule(user, approval);
  if (!allowed.ok) throw new Error(allowed.why);
  if (reason.trim().length < 10) throw new Error("Give a reason of at least 10 characters.");
  approval.overruledBy = { userId: user.id, reason: reason.trim(), at: nowIso() };
  d.audit.push(
    event({
      actor: `user:${user.id}`,
      action: `Overruled ${approval.role.replace("_", " ")} veto at ${gateLabel(gate)}`,
      launchId,
      recordVersion: launch.version,
      details: `Original veto: ${approval.reason}`,
      reason: reason.trim(),
    }),
  );
  settleGate(d, launch, gate);
  save(d);
}

/** Re-evaluate a gate after any decision and apply its effects when it passes. */
function settleGate(d: Db, launch: Launch & { gates: NonNullable<Launch["gates"]> }, gate: GateId) {
  const st = launch.gates[gate];
  const seats = requiredSeats(gate, launch.tier);
  const checksOk = gateChecks(gate, launch, gateCtx(d, launch)).every((c) => c.ok);
  const next = evaluateGate(st, seats, checksOk);
  if (next === st.status) return;
  st.status = next;
  const base = { launchId: launch.id, recordVersion: launch.version };

  if (next === "vetoed") {
    d.audit.push(event({ actor: "system", action: `${gateLabel(gate)} stopped by veto`, details: "The veto can't be overruled. Fix and resubmit.", ...base }));
    return;
  }
  if (next === "waiting_exception") {
    d.audit.push(event({ actor: "system", action: `${gateLabel(gate)} escalated to the CEO`, details: "A council veto needs a CEO decision within 48 hours.", ...base }));
    return;
  }
  if (next !== "passed") return;

  st.decidedAt = nowIso();
  d.audit.push(event({ actor: "system", action: `${gateLabel(gate)} passed`, details: `All seats cleared: ${seats.join(", ")}`, ...base }));

  if (gate === "G0") {
    launch.stage = "design";
    d.audit.push(event({ actor: "system", action: "Committed to develop", details: "The launch moves to Design.", ...base }));
  } else if (gate === "G1") {
    launch.lockedAt = nowIso();
    launch.thresholdsLockedAt ??= launch.lockedAt;
    launch.stage = "prepare";
    d.audit.push(event({ actor: "system", action: "Spec locked", details: "Recipe, price, pilot targets, control stores and stop rule are now frozen.", ...base }));
    // The launch spends its budget now (capex once, pilot stock each pilot). Other open launches are re-checked.
    const spend = spendAtLock(launch);
    launch.budgetSpend = [...(launch.budgetSpend ?? []), { at: launch.lockedAt, ...spend }];
    d.audit.push(
      event({
        actor: "agent:finance",
        action: "Launch budget spent",
        details: `${egp(spend.capexEgp + spend.pilotStockEgp)} (capex ${egp(spend.capexEgp)} + pilot stock ${egp(spend.pilotStockEgp)}) from ${quarterOf(launch.lockedAt)}`,
        ...base,
      }),
    );
    recheckBudgets(d);
  } else if (gate === "G2") {
    launch.stage = "pilot";
    if (launch.pilotDesign) launch.pilotDesign.startDate = todayIso();
    d.audit.push(event({ actor: "system", action: "Pilot is live", details: "Test stores start today.", ...base }));
    notifyStores(d, launch, launch.pilotDesign?.testStoreIds ?? [], `${launch.name} pilot starts today. Training and materials are in the packs.`);
  } else if (gate === "G3") {
    if (st.proposal === "scale") {
      launch.stage = "rollout";
      launch.rolloutStartedAt = nowIso();
      launch.setup = launch.setup ?? []; // the Setup agent turns it on one area a week, after IT approves each list
      notifyStores(d, launch, d.stores.map((s) => s.id), `${launch.name} is rolling out, one area a week. Training and materials are released.`);
    } else if (st.proposal === "stop") {
      stopLaunch(d, launch, "stopped");
    } else {
      // Iterate: back to Design as a new version, with a fresh set of gates; history stays in the audit log.
      // The recipe reopens, but pilot targets stay locked: only the CEO changes them (integrity rule 2).
      launch.stage = "design";
      launch.version += 1;
      launch.lockedAt = undefined;
      const g0 = launch.gates.G0;
      launch.gates = { ...emptyGates(), G0: g0 };
      launch.packs = undefined; // packs are redrafted after the next Spec lock
      launch.memo = undefined;
      launch.pilotClockOffsetDays = undefined;
      launch.published = undefined;
      launch.setup = undefined; // the new version is set up again from its new IT pack
      launch.pilotReminders = undefined;
      launch.urgent = undefined;
      // The recipe will change, so the new version is tasted and tested again.
      launch.tasteTest = undefined;
      launch.customerTest = undefined;
      if (launch.pilotDesign) launch.pilotDesign.startDate = "";
    }
    d.audit.push(
      event({
        actor: "system",
        action: `Decision: ${String(st.proposal).toUpperCase()}`,
        details:
          st.proposal === "iterate"
            ? `Back to Design as version ${launch.version}. Pilot targets stay locked; only the CEO can change them.`
            : `Launch moves to ${launch.stage}.`,
        ...base,
        recordVersion: launch.version,
      }),
    );
  } else if (gate === "G4") {
    const decision = st.proposal as MenuDecision;
    const assessment = assessOnMenu(launch, d.limits.categories[launch.category].minMarginPct, todayIso());
    const checkpoint = nextCheckpoint(launch) ?? assessment.daysLive;
    launch.reviews = [
      ...(launch.reviews ?? []),
      { checkpoint, daysLive: assessment.daysLive, decision, agentProposal: assessment.proposal, at: nowIso() },
    ];
    if (decision === "kill") stopLaunch(d, launch, "retired");
    else launch.stage = "sustain";
    // Another review ahead (Day 90, or a follow-up after FIX): the gate reopens for it.
    if (decision !== "kill" && nextCheckpoint(launch) !== undefined) st.status = "not_started";
    const next = nextCheckpoint(launch);
    d.audit.push(
      event({
        actor: "system",
        action: `Day-${checkpoint} decision: ${decision.toUpperCase()}`,
        details:
          decision === "kill"
            ? "Taken off the menu. Its menu slot is free (one in, one out)."
            : next
              ? `Stays on the menu. Next review at Day ${next}. Portfolio agent had proposed ${assessment.proposal.toUpperCase()}.`
              : `Stays on the menu. No further reviews. Portfolio agent had proposed ${assessment.proposal.toUpperCase()}.`,
        ...base,
      }),
    );
  }
}

/** Stores are told by the system; each notice is logged. */
function notifyStores(d: Db, launch: Launch, storeIds: string[], message: string) {
  const names = storeIds.map((id) => d.stores.find((s) => s.id === id)?.name ?? id);
  d.audit.push(
    event({
      actor: "system",
      action: `Stores notified (${names.length})`,
      launchId: launch.id,
      recordVersion: launch.version,
      details: `${message} Sent to: ${names.join(", ")}.`,
    }),
  );
}

/** W24: Stop (Gate 3) or Kill (Gate 4). Status changes now; IT and Supply Chain get their close-out tasks; stores are told. */
function stopLaunch(d: Db, launch: Launch, stage: "stopped" | "retired") {
  const at = nowIso();
  launch.stage = stage;
  launch.closeOut = closeOutTasks(at);
  const stores = stage === "stopped" ? [...(launch.pilotDesign?.testStoreIds ?? [])] : d.stores.map((s) => s.id);
  notifyStores(d, launch, stores, `${launch.name} is coming off the menu. Stop selling it today.`);
  d.audit.push(
    event({
      actor: "system",
      action: "Close-out tasks created",
      launchId: launch.id,
      recordVersion: launch.version,
      details: launch.closeOut.map((t) => `${t.label} (${t.role === "it_erp" ? "IT" : "Supply Chain"}, by ${t.dueDate})`).join("; "),
    }),
  );
}

/** IT or Supply Chain marks its close-out task done. */
export function completeCloseOut(launchId: string, user: User, key: CloseOutTask["key"]) {
  const d = db();
  const launch = d.launches.find((l) => l.id === launchId);
  if (!launch) throw new Error(`Launch ${launchId} not found`);
  const allowed = canCompleteCloseOut(user, launch, key);
  if (!allowed.ok) throw new Error(allowed.why);
  const task = launch.closeOut!.find((t) => t.key === key)!;
  task.doneBy = user.id;
  task.doneAt = nowIso();
  d.audit.push(event({ actor: `user:${user.id}`, action: `Done: ${task.label}`, launchId, recordVersion: launch.version, details: `Due ${task.dueDate}` }));
  save(d);
}

/** IT or the Launch Owner asks the Setup agent for the next change list (pilot set-up, or the next rollout area). */
export function prepareSetup(launchId: string, user: User): SetupChangeList {
  const d = db();
  const launch = findLaunch(d, launchId);
  const step = nextSetupStep(launch, d.stores, todayIso());
  const allowed = canRequestSetup(user, launch, step);
  if (!allowed.ok) throw new Error(allowed.why);
  const list: SetupChangeList = {
    ...prepareChangeList(launch, step!, d.stores),
    id: newId("su"),
    requestedBy: user.id,
    preparedAt: nowIso(),
    status: "prepared",
  };
  launch.setup = [...(launch.setup ?? []), list];
  const what = list.phase === "pilot" ? "pilot stores" : `area ${list.area} (week ${list.week})`;
  d.audit.push(
    event({
      actor: "agent:setup",
      action: `Change list prepared: ${what}`,
      launchId,
      recordVersion: launch.version,
      details: `Asked by ${user.name}. ${list.changes.map((c) => `${c.system}: ${c.action}`).join(" · ")}. From ${list.effectiveDate}. Waiting for IT's approval. ${SETUP_SOURCE}.`,
    }),
  );
  save(d);
  return list;
}

/** A named IT person approves; the Setup agent then applies it (simulated). Both are logged. */
export function approveSetup(launchId: string, user: User, listId: string) {
  const d = db();
  const launch = findLaunch(d, launchId);
  const list = (launch.setup ?? []).find((s) => s.id === listId);
  if (!list) throw new Error("Change list not found.");
  const today = todayIso();
  const allowed = canApproveSetup(user, launch, list, today);
  if (!allowed.ok) throw new Error(allowed.why);
  const at = nowIso();
  list.status = "applied";
  list.approvedBy = user.id;
  list.approvedAt = at;
  list.appliedAt = at;
  const what = list.phase === "pilot" ? "pilot stores" : `area ${list.area} (week ${list.week})`;
  const base = { launchId, recordVersion: launch.version };
  d.audit.push(event({ actor: `user:${user.id}`, action: `Approved Setup change list: ${what}`, details: `${list.changes.length} changes, from ${list.effectiveDate}`, ...base }));
  d.audit.push(
    event({
      actor: "agent:setup",
      action: `Applied change list: ${what}`,
      details: `${[...new Set(list.changes.map((c) => c.system))].join(", ")} in ${list.approvedStoreIds.length} stores (${list.approvedStoreIds.join(", ")}). Approved by ${user.name}. ${SETUP_SOURCE}.`,
      ...base,
    }),
  );
  if (list.phase === "pilot") {
    launch.published = { userId: user.id, at, channels: [...new Set(list.changes.filter((c) => c.system !== "ERP").map((c) => c.system))] };
    const g2 = launch.gates.G2;
    if (g2 && g2.status === "in_review") settleGate(d, launch, "G2");
  } else {
    notifyStores(d, launch, list.approvedStoreIds, `${launch.name} is on your menu from ${list.effectiveDate} (POS, Cilantro app, Talabat).`);
  }
  save(d);
}

/** IT sends a change list back, with a reason. The agent prepares a new one when asked. */
export function rejectSetup(launchId: string, user: User, listId: string, reason: string) {
  const d = db();
  const launch = findLaunch(d, launchId);
  const list = (launch.setup ?? []).find((s) => s.id === listId);
  if (!list) throw new Error("Change list not found.");
  if (user.role !== "it_erp") throw new Error("Only IT approves or rejects a Setup change list.");
  if (list.status !== "prepared") throw new Error("This change list isn't waiting for approval.");
  if (!reason.trim()) throw new Error("Give a reason.");
  list.status = "rejected";
  list.rejectedBy = user.id;
  list.rejectedReason = reason.trim();
  d.audit.push(
    event({
      actor: `user:${user.id}`,
      action: `Rejected Setup change list${list.phase === "pilot" ? ": pilot stores" : `: area ${list.area}`}`,
      launchId,
      recordVersion: launch.version,
      details: "Nothing was applied.",
      reason: reason.trim(),
    }),
  );
  save(d);
}

/** W19: the stop rule fired; Ops Excellence confirms the early stop. Logged with a reason. */
export function confirmEarlyStop(launchId: string, user: User, reason: string) {
  const d = db();
  const launch = findLaunch(d, launchId);
  const readout = readoutFor(d, launch);
  const allowed = canConfirmEarlyStop(user, launch, readout);
  if (!allowed.ok) throw new Error(allowed.why);
  if (reason.trim().length < 10) throw new Error("Give a reason of at least 10 characters.");
  const g3 = launch.gates.G3;
  g3.status = "passed";
  g3.proposal = "stop";
  g3.proposedBy = user.id;
  g3.proposalReason = reason.trim();
  g3.decidedAt = nowIso();
  d.audit.push(
    event({
      actor: `user:${user.id}`,
      action: "Confirmed early stop",
      launchId,
      recordVersion: launch.version,
      details: `The stop rule fired on pilot day ${readout.stop.triggeredOnDay}: "${launch.pilotDesign?.stopRule}"`,
      reason: reason.trim(),
    }),
  );
  stopLaunch(d, launch, "stopped");
  save(d);
}

// ---------- users and roles (Admin only) ----------

export function setUserRole(admin: User, userId: string, role: Role) {
  const d = db();
  if (!canManageUsers(admin)) throw new Error("Only the Admin assigns roles.");
  const u = d.users.find((x) => x.id === userId);
  if (!u) throw new Error("User not found.");
  if (u.id === admin.id) throw new Error("You can't change your own role.");
  if (u.role === role) return;
  const before = u.role;
  u.role = role;
  d.audit.push(event({ actor: `user:${admin.id}`, action: "Changed a role", details: `${u.name}: ${before} → ${role}` }));
  save(d);
}

// ---------- council meetings and deadlocks (T32, T33) ----------

const namesFor = (d: Db, roles: Role[]) => d.users.filter((u) => roles.includes(u.role)).map((u) => u.name);

/** A seat objects to the written round: it becomes a 30-minute council meeting and the others are told. */
export function objectAtGate(launchId: string, user: User, gate: GateId, reason: string) {
  const d = db();
  const launch = findLaunch(d, launchId);
  const allowed = canObject(user, launch, gate);
  if (!allowed.ok) throw new Error(allowed.why);
  const why = reason.trim();
  if (why.length < 10) throw new Error("Say what you object to, in at least 10 characters.");
  const st = launch.gates[gate];
  st.meeting = { round: st.round, userId: user.id, role: user.role, reason: why, at: nowIso() };
  const base = { launchId, recordVersion: launch.version };
  d.audit.push(
    event({
      actor: `user:${user.id}`,
      action: `Objected at ${gateLabel(gate)}: council meeting needed`,
      details: `Round ${st.round}. The written round becomes a 30-minute council meeting. If there is no decision in ${DEADLOCK_HOURS} hours, it goes to the CEO.`,
      reason: why,
      ...base,
    }),
  );
  const others = requiredSeats(gate, launch.tier).filter((r) => r !== user.role);
  const owner = d.users.find((u) => u.id === launch.ownerId)?.name;
  d.audit.push(
    event({
      actor: "system",
      action: "Council notified of a meeting",
      details: `${user.name} objected to ${launch.name} at ${gateLabel(gate)}. Sent to: ${[...namesFor(d, others), ...(owner ? [owner] : [])].join(", ")}.`,
      ...base,
    }),
  );
  save(d);
}

/** The CEO decides a deadlocked meeting. Approve clears the council seats (never Quality's); Reject returns it to the owner. */
export function resolveDeadlock(launchId: string, user: User, gate: GateId, decision: "approve" | "reject", reason: string) {
  const d = db();
  const launch = findLaunch(d, launchId);
  const allowed = canResolveDeadlock(user, launch, gate);
  if (!allowed.ok) throw new Error(allowed.why);
  const why = reason.trim();
  if (why.length < 10) throw new Error("Give a reason of at least 10 characters.");
  const st = launch.gates[gate];
  st.ceoResolution = { round: st.round, userId: user.id, decision, reason: why, at: nowIso() };
  d.audit.push(
    event({
      actor: `user:${user.id}`,
      action: `Decided the deadlock at ${gateLabel(gate)}: ${decision === "approve" ? "APPROVE" : "REJECT"}`,
      launchId,
      recordVersion: launch.version,
      details: decision === "approve" ? "Clears the council seats. Quality's food-safety decision still stands on its own." : "The submission goes back to the Launch Owner.",
      reason: why,
    }),
  );
  if (decision === "reject") {
    st.status = "not_started";
  } else {
    settleGate(d, launch, gate);
  }
  save(d);
}

/** Demo only: let 48 hours pass on an open council meeting, so the escalation can be shown. Logged. */
export function demoPassMeetingTime(launchId: string, user: User, gate: GateId) {
  const d = db();
  const launch = findLaunch(d, launchId);
  assertDemoClock(user);
  const st = launch.gates[gate];
  if (!st.meeting || st.meeting.round !== st.round || st.status !== "in_review") throw new Error("There is no open council meeting.");
  const original = st.meeting.at;
  st.meeting.at = new Date(Date.parse(st.meeting.at) - DEADLOCK_HOURS * 3_600_000).toISOString();
  d.audit.push(
    event({
      actor: `user:${user.id}`,
      action: `Demo: ${DEADLOCK_HOURS} hours passed on the council meeting`,
      launchId,
      recordVersion: launch.version,
      details: `${gateLabel(gate)}. Meeting really called at ${original}; demo clock set it to ${st.meeting.at}.`,
    }),
  );
  save(d);
  runTimers();
}

/**
 * Demo clocks fast-forward the council timers. Only the Experiment Lead (who runs the demo and never sits at a
 * gate) may move them: the CEO decides deadlocks, so the CEO can't also skip the wait that creates one.
 */
function assertDemoClock(user: User) {
  if (user.role !== "experiment_lead") throw new Error("Only the Experiment Lead moves the demo clock. The CEO decides deadlocks, so can't skip the wait.");
}

const ROLE_NAMES: Partial<Record<Role, string>> ={ ops_excellence: "Ops Excellence", marcom: "Marcom", quality: "Quality", ceo: "the CEO" };

/** Demo only: let the 24-hour written window pass on a Tier 2 round, so the automatic meeting can be shown. Logged. */
export function demoPassWrittenWindow(launchId: string, user: User, gate: GateId) {
  const d = db();
  const launch = findLaunch(d, launchId);
  assertDemoClock(user);
  const st = launch.gates[gate];
  if (launch.tier !== 2 || st.status !== "in_review" || !st.proposedAt || st.meeting?.round === st.round) {
    throw new Error("There is no open Tier 2 written round.");
  }
  const original = st.proposedAt;
  st.proposedAt = new Date(Date.parse(st.proposedAt) - WRITTEN_WINDOW_HOURS * 3_600_000).toISOString();
  d.audit.push(
    event({
      actor: `user:${user.id}`,
      action: `Demo: ${WRITTEN_WINDOW_HOURS} hours passed on the written round`,
      launchId,
      recordVersion: launch.version,
      details: `${gateLabel(gate)}. Really submitted at ${original}; demo clock set it to ${st.proposedAt}.`,
    }),
  );
  save(d);
  runTimers();
}

/**
 * An agent lowered by the spot-check: a person in the owning team confirms its current result on this launch.
 * The confirmation covers this record version (or pilot day) only, and is logged.
 */
export function confirmAgentResult(launchId: string, user: User, agent: string) {
  const d = db();
  const launch = findLaunch(d, launchId);
  const level = agentLevel(agent, d.spotChecks ?? []);
  const allowed = canConfirmAgent(user, agent, level);
  if (!allowed.ok) throw new Error(allowed.why);
  const today = todayIso();
  if (isConfirmed(agent, launch, today)) throw new Error("Already confirmed for this version.");
  const basis = confirmationBasis(agent, launch, today);
  launch.agentConfirmations = [...(launch.agentConfirmations ?? []), { agent, basis, userId: user.id, at: nowIso() }];
  const label = AGENT_LABEL[agent] ?? agent;
  const result =
    agent === "tiering"
      ? `Tier ${launch.tier}`
      : agent === "finance"
        ? launch.financeCheck?.result === "pass" ? "Passes" : launch.financeCheck?.override ? "Blocked, overridden" : "Blocked"
        : agent === "capacity"
          ? launch.capacityCheck?.result === "pass" ? "Passes" : launch.capacityCheck?.override ? "Blocked, overridden" : "Blocked"
          : `Readout for pilot ${basis}`;
  d.audit.push(
    event({
      actor: `user:${user.id}`,
      action: `Confirmed the ${label} result`,
      launchId,
      recordVersion: launch.version,
      details: `${result}. The agent is at ${LEVEL_LABEL[level]}, so a person confirms its result (${basis}).`,
    }),
  );
  for (const g of ["G0", "G1", "G3"] as const) {
    const s = launch.gates[g].status;
    if (s === "in_review" || s === "waiting_exception") settleGate(d, launch, g);
  }
  save(d);
}

/**
 * Timed jobs, run on every page load: deadlock escalation after 48 hours (T33) and the Pilot Analyst's
 * reminders 3, 2 and 1 days before a pilot ends (T38). Each is logged once.
 */
export function runTimers(now = nowIso()) {
  const d = db();
  let changed = false;
  for (const launch of d.launches) {
    for (const st of Object.values(launch.gates ?? {})) {
      // Tier 2: seats still open 24 hours after submission → the written round becomes a council meeting.
      const seats = requiredSeats(st.gate, launch.tier);
      const pending = seats.filter((r) => seatStatus(st, r).status === "pending");
      if (writtenWindowDue(st, launch.tier, seats.length, pending.length, now)) {
        const who = pending.map((r) => ROLE_NAMES[r] ?? r).join(", ");
        st.meeting = {
          round: st.round,
          userId: "system",
          reason: `no written decision from ${who} within ${WRITTEN_WINDOW_HOURS} hours`,
          at: now,
          overdue: true,
        };
        const owner = d.users.find((u) => u.id === launch.ownerId)?.name;
        d.audit.push(
          event({
            actor: "system",
            action: `${gateLabel(st.gate)}: ${WRITTEN_WINDOW_HOURS}-hour written window passed, council meeting called`,
            launchId: launch.id,
            recordVersion: launch.version,
            details: `Round ${st.round}. Still waiting for ${who}. Sent to: ${[...namesFor(d, seats), ...(owner ? [owner] : [])].join(", ")}. With no decision in ${DEADLOCK_HOURS} hours, it goes to the CEO.`,
          }),
        );
        changed = true;
      }
      if (!deadlockDue(st, now)) continue;
      st.escalatedAt = now;
      st.status = "waiting_exception";
      const objector = d.users.find((u) => u.id === st.meeting?.userId)?.name ?? "A council member";
      const since = st.meeting?.overdue ? "the meeting was called" : `${objector}'s objection`;
      d.audit.push(
        event({
          actor: "system",
          action: `${gateLabel(st.gate)} deadlock escalated to the CEO`,
          launchId: launch.id,
          recordVersion: launch.version,
          details: `No decision ${DEADLOCK_HOURS} hours after ${since}. Sent to: ${namesFor(d, ["ceo"]).join(", ")}.`,
        }),
      );
      changed = true;
    }
    const daysRun = pilotDaysRun(launch, todayIso());
    const left = reminderDue(launch, daysRun);
    if (left !== undefined) {
      launch.pilotReminders = [...(launch.pilotReminders ?? []), { daysLeft: left, at: now }];
      const owner = d.users.find((u) => u.id === launch.ownerId)?.name ?? "the Launch Owner";
      d.audit.push(
        event({
          actor: "agent:readout",
          action: `Reminder: pilot ends in ${left} day${left === 1 ? "" : "s"}`,
          launchId: launch.id,
          recordVersion: launch.version,
          details: `Sent to ${owner}. Day ${daysRun} of ${launch.pilotDesign?.durationDays ?? 14}. Ask for the decision memo and book the Gate 3 decision.`,
        }),
      );
      changed = true;
    }
  }
  for (const launch of d.launches) if (runGuardian(d, launch, now)) changed = true;
  if (raisePortfolioPrompts(d)) changed = true;
  // Scout keeps its cards current (monthly trends, menu slots, new launches); only a changed ranking is logged.
  const cards = JSON.stringify((d.ideas ?? []).map((i) => i.scoutCard));
  scoutIdeas(d);
  if (JSON.stringify((d.ideas ?? []).map((i) => i.scoutCard)) !== cards) changed = true;
  if (changed) save(d);
}

// ---------- Guardian agent (milestone 8) ----------

/** Once per on-menu day: check the stores where the product is on and flag what breaks a standard. Logged as agent:guardian. */
function runGuardian(d: Db, launch: Launch, now: string): boolean {
  if (!ON_MENU.includes(launch.stage)) return false;
  const today = todayIso();
  const day = daysLive(launch, today);
  if (launch.guardianCheckedDay === day) return false;
  launch.guardianCheckedDay = day;
  const live = liveStoreIds(launch, d.stores, today);
  const baseline = ruleValue(d.limits.quarter, "complaintsBaselinePer1000");
  const open = new Set(openFlags(launch).map((f) => `${f.kind}:${f.storeId}`));
  for (const draft of scanDay(launch, d.stores, live, day, baseline)) {
    if (open.has(`${draft.kind}:${draft.storeId}`)) continue; // one open flag per store and kind
    const flag: GuardianFlag = { ...draft, id: newId("gf"), raisedAt: now, status: "open" };
    launch.guardianFlags = [...(launch.guardianFlags ?? []), flag];
    open.add(`${flag.kind}:${flag.storeId}`);
    d.audit.push(
      event({
        actor: "agent:guardian",
        action: `Flag: ${FLAG_LABEL[flag.kind].toLowerCase()} at ${d.stores.find((s) => s.id === flag.storeId)?.name ?? flag.storeId}`,
        launchId: launch.id,
        recordVersion: launch.version,
        details: `${flag.evidence}. Standard: ${flag.standard}. Source: ${flag.source}. Sent to: ${namesFor(d, flagDeciders(flag)).join(", ")}. The agent does not pull the product.`,
      }),
    );
  }
  return true;
}

export function resolveGuardianFlag(launchId: string, user: User, flagId: string, note: string) {
  const d = db();
  const launch = findLaunch(d, launchId);
  const allowed = canResolveFlag(user, launch, flagId);
  if (!allowed.ok) throw new Error(allowed.why);
  if (note.trim().length < 10) throw new Error("Say what was done, in at least 10 characters.");
  const flag = launch.guardianFlags!.find((f) => f.id === flagId)!;
  flag.status = "resolved";
  flag.resolvedBy = user.id;
  flag.resolvedAt = nowIso();
  flag.note = note.trim();
  d.audit.push(
    event({
      actor: `user:${user.id}`,
      action: `Closed Guardian flag: ${FLAG_LABEL[flag.kind].toLowerCase()} at ${d.stores.find((s) => s.id === flag.storeId)?.name ?? flag.storeId}`,
      launchId,
      recordVersion: launch.version,
      details: flag.evidence,
      reason: flag.note,
    }),
  );
  save(d);
}

// ---------- Station copilot (milestone 8) ----------

/** Crew question at the station, answered from the approved Training pack only. Logged as agent:copilot. */
export async function askCopilot(launchId: string, user: User, question: string): Promise<CopilotAnswer & { packDraft: number }> {
  const q = question.trim().slice(0, 300);
  if (q.length < 3) throw new Error("Type a question.");
  const launch = getLaunch(launchId);
  if (!launch) throw new Error(`Launch ${launchId} not found`);
  const allowed = canAskCopilot(user, launch);
  if (!allowed.ok) throw new Error(allowed.why);
  const pack = approvedTrainingPack(launch)!;
  const result = await answerFromPack(q, pack.content, launch.name);
  const d = db();
  d.audit.push(
    event({
      actor: "agent:copilot",
      action: result.kind === "quoted" ? "Station copilot answered from the Training pack" : "Station copilot: not in the Training pack",
      launchId,
      recordVersion: launch.version,
      details: `Asked by ${user.name}: "${q}". ${
        result.kind === "quoted" ? `Quoted ${result.quotes.length} line${result.quotes.length === 1 ? "" : "s"} from Training pack draft ${pack.draftNumber}.` : "Pointed to the trainer."
      } ${result.source === "ai" ? `Worded by Claude (${result.model}).` : `Rule-based${result.fallbackReason ? ` (${result.fallbackReason})` : ""}.`}`,
    }),
  );
  save(d);
  return { ...result, packDraft: pack.draftNumber };
}

// ---------- taste and customer tests, urgency, control stores ----------

export function recordTasteTest(launchId: string, user: User, result: "good" | "rework" | "reject", note: string) {
  const launch = getLaunch(launchId);
  if (!launch) throw new Error(`Launch ${launchId} not found`);
  const allowed = canRecordTests(user, launch);
  if (!allowed.ok) throw new Error(allowed.why);
  if (result !== "good" && note.trim().length < 10) throw new Error("Say what the Tasting Team asked for, in at least 10 characters.");
  return applyChange(launchId, user, "Recorded the taste test", (l) => {
    l.tasteTest = { result, note: note.trim(), date: todayIso(), recordedBy: user.id };
    return `Tasting Team: ${TASTE_LABEL[result]}${note.trim() ? `. ${note.trim()}` : ""}`;
  }, {});
}

export function recordCustomerTest(launchId: string, user: User, score: number, people: number, note: string) {
  const launch = getLaunch(launchId);
  if (!launch) throw new Error(`Launch ${launchId} not found`);
  const allowed = canRecordTests(user, launch);
  if (!allowed.ok) throw new Error(allowed.why);
  if (!(score >= 0 && score <= 10)) throw new Error("The score is out of 10.");
  if (!Number.isInteger(people) || people < 1) throw new Error("Say how many customers took part.");
  return applyChange(launchId, user, "Recorded the customer test", (l) => {
    l.customerTest = { score, people, note: note.trim(), date: todayIso(), recordedBy: user.id };
    return `${score} out of 10 from ${people} customers (CRM)${note.trim() ? `. ${note.trim()}` : ""}`;
  }, {});
}

export function markUrgent(launchId: string, user: User, reason: string) {
  const d = db();
  const launch = findLaunch(d, launchId);
  const allowed = canMarkUrgent(user, launch);
  if (!allowed.ok) throw new Error(allowed.why);
  const why = reason.trim();
  if (why.length < 10) throw new Error("Give a reason of at least 10 characters.");
  launch.urgent = { userId: user.id, reason: why, at: nowIso() };
  d.audit.push(
    event({
      actor: `user:${user.id}`,
      action: "Marked Urgent: shorter store notice",
      launchId,
      recordVersion: launch.version,
      details: `Go-live may come sooner than ${ruleValue(d.limits.quarter, "noticeWorkingDays")} working days after Gate 1.`,
      reason: why,
    }),
  );
  if (launch.gates.G2.status === "in_review") settleGate(d, launch, "G2");
  save(d);
}

/** Pilot Analyst (level 1): matched control stores for the current test stores. A person applies them. */
export function getControlSuggestion(launchId: string): string[] {
  const d = db();
  const launch = d.launches.find((l) => l.id === launchId);
  if (!launch) throw new Error(`Launch ${launchId} not found`);
  return suggestControlStores(launch.pilotDesign?.testStoreIds ?? [], d.stores, d.launches.filter((l) => l.id !== launchId));
}

// ---------- Rules page ----------

export function updateRule(user: User, key: RuleKey, value: number) {
  const d = db();
  const allowed = canEditRule(user, key);
  if (!allowed.ok) throw new Error(allowed.why);
  const def = RULES.find((r) => r.key === key)!;
  if (!Number.isFinite(value) || value < def.min || value > def.max) throw new Error(`${def.label}: choose ${def.min} to ${def.max}.`);
  const before = ruleValue(d.limits.quarter, key);
  if (before === value) return;
  d.limits.quarter[key] = value;
  d.audit.push(event({ actor: `user:${user.id}`, action: "Changed a rule", details: `${def.label}: ${before} → ${value} ${def.unit}` }));
  if (key === "maxPrepSeconds") for (const l of d.launches) refreshCapacity(d, l);
  if (key === "launchBudgetEgp") recheckBudgets(d);
  save(d);
}

// ---------- monthly spot-check ----------

export function getSpotCheck(month = todayIso().slice(0, 7)) {
  const d = db();
  const checks = d.spotChecks ?? [];
  const outputs = d.audit.filter((e) => e.actor.startsWith("agent:") && cairoDate(e.at).slice(0, 7) === month).length;
  return {
    month,
    outputs,
    sample: monthlySample(d.audit, month),
    checks: checks.filter((c) => c.month === month),
    agents: Object.keys(AGENT_LABEL).map((a) => ({ agent: a, label: AGENT_LABEL[a], level: agentLevel(a, checks) })),
  };
}

export function recordSpotCheck(user: User, eventId: string, verdict: "correct" | "error", note: string) {
  const d = db();
  const allowed = canSpotCheck(user);
  if (!allowed.ok) throw new Error(allowed.why);
  const month = todayIso().slice(0, 7);
  const e = monthlySample(d.audit, month).find((x) => x.id === eventId);
  if (!e) throw new Error("That output isn't in this month's sample.");
  d.spotChecks ??= [];
  if (d.spotChecks.some((c) => c.eventId === eventId)) throw new Error("Already checked.");
  const why = note.trim();
  if (verdict === "error" && why.length < 10) throw new Error("Say what was wrong, in at least 10 characters.");
  const agent = e.actor.slice(6);
  const before = agentLevel(agent, d.spotChecks);
  d.spotChecks.push({ id: newId("sc"), month, eventId, agent, verdict, note: why, userId: user.id, at: nowIso() });
  const after = agentLevel(agent, d.spotChecks);
  const label = AGENT_LABEL[agent] ?? agent;
  d.audit.push(
    event({
      actor: `user:${user.id}`,
      action: `Spot-check: ${verdict === "correct" ? "correct" : "error found"}`,
      launchId: e.launchId,
      details: `${label}: "${e.action}"`,
      reason: why || undefined,
    }),
  );
  if (verdict === "error") {
    d.audit.push(
      event({
        actor: "system",
        action: after < before ? `Autonomy lowered: ${label}` : `Autonomy unchanged: ${label}`,
        details: after < before ? `${LEVEL_LABEL[before]} → ${LEVEL_LABEL[after]}` : `Already at ${LEVEL_LABEL[after]}, the lowest. Flagged for the CEO.`,
      }),
    );
  }
  save(d);
}

// ---------- on the menu: Day-30/90 reviews ----------

export function getMenuAssessment(launchId: string): MenuAssessment {
  const d = db();
  const launch = d.launches.find((l) => l.id === launchId);
  if (!launch) throw new Error(`Launch ${launchId} not found`);
  return assessOnMenu(launch, d.limits.categories[launch.category].minMarginPct, todayIso());
}

export function getMenuSlots(): MenuSlotsInfo {
  const d = db();
  return menuSlots(d.launches, d.limits.quarter.menuSlots);
}

/** Demo only: move the on-menu clock forward so Day-30/90 reviews can be shown. Logged. */
export function advanceLiveClock(launchId: string, user: User, days: number) {
  const d = db();
  const launch = d.launches.find((l) => l.id === launchId);
  if (!launch) throw new Error(`Launch ${launchId} not found`);
  const allowed = canAdvanceLiveClock(user, launch);
  if (!allowed.ok) throw new Error(allowed.why);
  if (!Number.isInteger(days) || days < 1 || days > 90) throw new Error("Move the clock 1 to 90 days.");
  const before = daysLive(launch, todayIso());
  launch.liveClockOffsetDays = (launch.liveClockOffsetDays ?? 0) + days;
  d.audit.push(
    event({
      actor: `user:${user.id}`,
      action: "Demo: moved the on-menu clock forward",
      launchId,
      recordVersion: launch.version,
      details: `Day ${before} → ${daysLive(launch, todayIso())} on the menu. Simulated data only.`,
    }),
  );
  save(d);
}

// ---------- team packs (Brief agent drafts, each team approves its own) ----------

function briefFacts(d: Db, launch: Launch): BriefFacts {
  return { launch, stores: d.stores, ownerName: d.users.find((u) => u.id === launch.ownerId)?.name ?? "Launch Owner" };
}

function storeDraft(d: Db, launch: Launch, team: PackTeam, draft: PackDraft, action: string, note?: string) {
  const prev = launch.packs?.[team];
  launch.packs ??= {};
  launch.packs[team] = {
    team,
    content: draft.content,
    source: draft.source,
    model: draft.model,
    preparedBy: "agent:brief",
    status: "draft",
    draftNumber: (prev?.draftNumber ?? 0) + 1,
    recordVersion: launch.version,
    generatedAt: nowIso(),
  };
  d.audit.push(
    event({
      actor: "agent:brief",
      action: `${action} ${PACK_TEAM_LABEL[team]} pack`,
      launchId: launch.id,
      recordVersion: launch.version,
      details:
        draft.source === "ai"
          ? `AI draft (${draft.model}). Waiting for ${PACK_TEAM_LABEL[team]} to approve.`
          : `Template draft: ${draft.fallbackReason ?? "AI not connected"}. Waiting for ${PACK_TEAM_LABEL[team]} to approve.`,
      reason: note,
    }),
  );
}

/** Launch Owner asks the Brief agent for every missing or out-of-date pack. */
export async function generatePacks(launchId: string, user: User): Promise<PackTeam[]> {
  const d = db();
  const launch = d.launches.find((l) => l.id === launchId);
  if (!launch) throw new Error(`Launch ${launchId} not found`);
  const allowed = canGeneratePacks(user, launch);
  if (!allowed.ok) throw new Error(allowed.why);
  const teams = teamsToDraft(launch);
  const version = launch.version;
  d.audit.push(
    event({
      actor: `user:${user.id}`,
      action: "Asked the Brief agent for team packs",
      launchId,
      recordVersion: version,
      details: teams.map((t) => PACK_TEAM_LABEL[t]).join(", "),
    }),
  );
  const facts = briefFacts(d, launch);
  const drafts = await Promise.all(teams.map((t) => draftPack(t, facts)));
  // The record may have changed while the agent was writing; drafts for an old version are dropped.
  if (launch.version !== version) throw new Error("The record changed while the agent was drafting. Try again.");
  teams.forEach((t, i) => storeDraft(d, launch, t, drafts[i], "Drafted"));
  save(d);
  return teams;
}

/** A person in the team approves its pack, or sends it back with a note. */
export function decidePack(launchId: string, user: User, team: PackTeam, decision: "approve" | "changes", note: string) {
  const d = db();
  const launch = d.launches.find((l) => l.id === launchId);
  if (!launch) throw new Error(`Launch ${launchId} not found`);
  const allowed = canDecidePack(user, launch, team);
  if (!allowed.ok) throw new Error(allowed.why);
  const why = note.trim();
  if (decision === "changes" && why.length < 10) throw new Error("Say what to change, in at least 10 characters.");
  const pack = launch.packs![team]!;
  pack.status = decision === "approve" ? "approved" : "changes_requested";
  pack.decidedBy = user.id;
  pack.decidedAt = nowIso();
  pack.note = why || undefined;
  d.audit.push(
    event({
      actor: `user:${user.id}`,
      action: `${decision === "approve" ? "Approved" : "Asked for changes to"} ${PACK_TEAM_LABEL[team]} pack`,
      launchId,
      recordVersion: launch.version,
      details: `Draft ${pack.draftNumber} (${pack.source === "ai" ? "AI draft" : "template draft"})`,
      reason: why || undefined,
    }),
  );
  const g2 = launch.gates?.G2;
  if (g2 && g2.status === "in_review") settleGate(d, launch as Launch & { gates: NonNullable<Launch["gates"]> }, "G2");
  save(d);
}

// ---------- Studio agent (milestone 7): image and video briefs, Marcom approves ----------

export async function generateStudioBrief(launchId: string, user: User) {
  const d = db();
  const launch = findLaunch(d, launchId);
  const allowed = canRequestStudio(user, launch);
  if (!allowed.ok) throw new Error(allowed.why);
  const pack = approvedMarcomPack(launch)!;
  const version = launch.version;
  const draft = await draftStudio(launch, pack.content);
  if (launch.version !== version) throw new Error("The record changed while the agent was drafting. Try again.");
  launch.studioBrief = {
    content: draft.content,
    source: draft.source,
    model: draft.model,
    preparedBy: "agent:studio",
    marcomDraftNumber: pack.draftNumber,
    recordVersion: version,
    draftNumber: (launch.studioBrief?.draftNumber ?? 0) + 1,
    generatedAt: nowIso(),
    status: "draft",
  };
  d.audit.push(
    event({
      actor: "agent:studio",
      action: "Drafted the image and video brief",
      launchId,
      recordVersion: version,
      details: `Asked by ${user.name}. Draft ${launch.studioBrief.draftNumber}, from Marcom pack draft ${pack.draftNumber}. ${draft.source === "ai" ? `AI draft (${draft.model})` : `Template draft (${draft.fallbackReason})`}. Marcom approves; nothing is published by the agent.`,
    }),
  );
  save(d);
}

export function decideStudioBrief(launchId: string, user: User, decision: "approve" | "changes", note: string) {
  const d = db();
  const launch = findLaunch(d, launchId);
  const allowed = canDecideStudio(user, launch);
  if (!allowed.ok) throw new Error(allowed.why);
  const why = note.trim();
  if (decision === "changes" && why.length < 10) throw new Error("Say what to change, in at least 10 characters.");
  const b = launch.studioBrief!;
  b.status = decision === "approve" ? "approved" : "changes_requested";
  b.decidedBy = user.id;
  b.decidedAt = nowIso();
  b.note = why || undefined;
  d.audit.push(
    event({
      actor: `user:${user.id}`,
      action: decision === "approve" ? "Approved the image and video brief" : "Asked for changes to the image and video brief",
      launchId,
      recordVersion: launch.version,
      details: `Studio draft ${b.draftNumber} (${b.source === "ai" ? "AI draft" : "template draft"}).`,
      reason: why || undefined,
    }),
  );
  save(d);
}

/** The reviewing team edits the agent's draft before approving it. The edit is logged; approval is a separate step. */
export function editPack(launchId: string, user: User, team: PackTeam, content: string) {
  const d = db();
  const launch = d.launches.find((l) => l.id === launchId);
  if (!launch) throw new Error(`Launch ${launchId} not found`);
  const allowed = canEditPack(user, launch, team);
  if (!allowed.ok) throw new Error(allowed.why);
  const text = content.trim();
  if (text.length < 20) throw new Error("The pack can't be shorter than 20 characters.");
  const pack = launch.packs![team]!;
  if (pack.content === text) return;
  const before = pack.content.length;
  pack.content = text;
  pack.editedBy = user.id;
  pack.editedAt = nowIso();
  d.audit.push(
    event({
      actor: `user:${user.id}`,
      action: `Edited ${PACK_TEAM_LABEL[team]} pack`,
      launchId,
      recordVersion: launch.version,
      details: `Draft ${pack.draftNumber}: ${before} → ${text.length} characters`,
    }),
  );
  save(d);
}

/** Launch Owner or the team asks the agent for a new draft; the team's note is passed to the agent. */
export async function redraftPack(launchId: string, user: User, team: PackTeam, confirmOverwrite = false) {
  const d = db();
  const launch = d.launches.find((l) => l.id === launchId);
  if (!launch) throw new Error(`Launch ${launchId} not found`);
  const allowed = canRedraftPack(user, launch, team, confirmOverwrite);
  if (!allowed.ok) throw new Error(allowed.why);
  const wasApproved = launch.packs?.[team]?.status === "approved" && launch.packs[team]?.recordVersion === launch.version;
  const note = launch.packs?.[team]?.status === "changes_requested" ? launch.packs[team]?.note : undefined;
  const version = launch.version;
  const draft = await draftPack(team, briefFacts(d, launch), note);
  if (launch.version !== version) throw new Error("The record changed while the agent was drafting. Try again.");
  storeDraft(d, launch, team, draft, `Redrafted (asked by ${user.name})`, note);
  if (wasApproved) {
    d.audit.push(
      event({
        actor: `user:${user.id}`,
        action: `Overwrote the approved ${PACK_TEAM_LABEL[team]} pack`,
        launchId,
        recordVersion: launch.version,
        details: `The approval is reset. ${PACK_TEAM_LABEL[team]} reviews the new draft.`,
      }),
    );
  }
  save(d);
}

// ---------- pilot readout and Gate 3 memo ----------

const minMargin = (d: Db, launch: Launch) => d.limits.categories[launch.category].minMarginPct;

/** The readout under today's rules: Finance's margin floor, Quality's complaints baseline, Supply's stock cover. */
function readoutFor(d: Db, launch: Launch): Readout {
  return buildReadout(launch, todayIso(), minMargin(d, launch), {
    complaintsBaseline: ruleValue(d.limits.quarter, "complaintsBaselinePer1000"),
    stockCoverDays: ruleValue(d.limits.quarter, "stockCoverDays"),
  });
}

export function getReadout(launchId: string): Readout {
  const d = db();
  const launch = d.launches.find((l) => l.id === launchId);
  if (!launch) throw new Error(`Launch ${launchId} not found`);
  return readoutFor(d, launch);
}

/** Launch Owner or Experiment Lead asks the Pilot Readout agent for the Gate 3 memo. */
export async function generateMemo(launchId: string, user: User) {
  const d = db();
  const launch = d.launches.find((l) => l.id === launchId);
  if (!launch) throw new Error(`Launch ${launchId} not found`);
  const readout = readoutFor(d, launch);
  const allowed = canRequestMemo(user, launch, readout.daysRun);
  if (!allowed.ok) throw new Error(allowed.why);
  const draft = await draftMemo(launch, readout, d.stores);
  if (readoutFor(d, launch).daysRun !== readout.daysRun) throw new Error("The pilot moved on while the agent was writing. Try again.");
  launch.memo = {
    content: draft.content,
    source: draft.source,
    model: draft.model,
    preparedBy: "agent:readout",
    requestedBy: user.id,
    recommendation: readout.recommendation,
    pilotDay: readout.daysRun,
    recordVersion: launch.version,
    generatedAt: nowIso(),
  };
  d.audit.push(
    event({
      actor: "agent:readout",
      action: `Drafted Gate 3 memo: recommends ${readout.recommendation.toUpperCase()}`,
      launchId,
      recordVersion: launch.version,
      details: `Day ${readout.daysRun} of ${readout.durationDays}. ${readout.why} ${
        draft.source === "ai" ? `AI draft (${draft.model}).` : `Template draft: ${draft.fallbackReason ?? "AI not connected"}.`
      } Asked by ${user.name}.`,
    }),
  );
  save(d);
}

/** Demo only: move the simulated pilot clock forward. Logged; not a record change. */
export function advancePilotClock(launchId: string, user: User, days: number) {
  const d = db();
  const launch = d.launches.find((l) => l.id === launchId);
  if (!launch) throw new Error(`Launch ${launchId} not found`);
  const allowed = canAdvanceClock(user, launch);
  if (!allowed.ok) throw new Error(allowed.why);
  if (!Number.isInteger(days) || days < 1 || days > 14) throw new Error("Move the clock 1 to 14 days.");
  const before = buildReadout(launch, todayIso()).daysRun;
  launch.pilotClockOffsetDays = (launch.pilotClockOffsetDays ?? 0) + days;
  const after = buildReadout(launch, todayIso()).daysRun;
  d.audit.push(
    event({
      actor: `user:${user.id}`,
      action: "Demo: moved the pilot clock forward",
      launchId,
      recordVersion: launch.version,
      details: `Pilot day ${before} → ${after}. Simulated data only.`,
    }),
  );
  save(d);
}

// ---------- Idea Inbox and the monthly Launch Council (milestone 7) ----------

export const listIdeas = (): Idea[] => db().ideas ?? [];
export const getIdea = (id: string): Idea | undefined => listIdeas().find((i) => i.id === id);

function freeMenuSlots(d: Db): number {
  const s = menuSlots(d.launches, d.limits.quarter.menuSlots);
  return Math.max(0, s.total - s.used);
}

function budgetLeft(d: Db): number {
  return d.limits.quarter.launchBudgetEgp - budgetUsedEgp(d.launches, todayIso());
}

/** What the council checks before picking: the quarter's launch budget left and free menu slots. */
export function getCouncilFacts() {
  const d = db();
  return { budgetLeftEgp: budgetLeft(d), budgetEgp: d.limits.quarter.launchBudgetEgp, freeMenuSlots: freeMenuSlots(d), month: councilMonthOf(nowIso()) };
}

/**
 * Scout (Level 1, draft only) writes a card for each idea still in the inbox and ranks them.
 * Numbers are rebuilt from the latest sample data; an AI-written "why now" is kept. New cards and a
 * changed ranking are logged as agent:scout. Scout never picks.
 */
function scoutIdeas(d: Db) {
  const ideas = (d.ideas ?? []).filter(isPickable);
  const ctx = {
    launches: d.launches,
    bands: d.limits.categories,
    freeMenuSlots: freeMenuSlots(d),
    today: todayIso(),
    sources: loadSources(),
    sampleStoreCount: d.stores.length,
  };
  const ranked = rankCards(ideas.map((i) => ({ id: i.id, idea: i, card: buildCard(i, ctx) })));
  const before = ideas.filter((i) => i.scoutCard).sort((a, b) => a.scoutCard!.rank - b.scoutCard!.rank).map((i) => i.id).join(",");
  const at = nowIso();
  for (const r of ranked) {
    const prev = r.idea.scoutCard;
    const keepAi = prev?.source === "ai" ? { whyNow: prev.whyNow, source: prev.source, model: prev.model } : {};
    const keepResearch = prev?.research ? { research: prev.research } : {};
    r.idea.scoutCard = { ...r.card, ...keepAi, ...keepResearch, rank: r.rank, rankReasons: r.rankReasons, generatedAt: prev?.generatedAt ?? at };
    if (!prev) {
      d.audit.push(
        event({
          actor: "agent:scout",
          action: "Wrote a Scout card",
          ideaId: r.idea.id,
          details: `${r.idea.title}: provisional Tier ${r.card.provisionalTier}; ${r.card.salesRange.low}–${r.card.salesRange.high} ${r.card.salesRange.unit} (${r.card.salesRange.source}); cannibalisation ${r.card.cannibalisationRisk.level}. AI draft; the council picks.`,
        }),
      );
    }
  }
  const after = ranked.map((r) => r.id).join(",");
  if (ranked.length && after !== before) {
    d.audit.push(
      event({
        actor: "agent:scout",
        action: "Ranked the Idea Inbox",
        details: ranked
          .map((r) => `${r.rank}. ${r.idea.title} (${r.card.grossProfit ? `about EGP ${r.card.score}k gross profit a month` : "no gross-profit estimate: no category yet"})`)
          .join("; "),
      }),
    );
  }
}

export interface NewIdeaInput {
  title: string;
  category?: Category;
  source: IdeaSource;
  evidence: string;
  priceEgp?: number;
  needs?: Idea["needs"];
}

/** Anyone submits an idea. Scout writes its card and re-ranks the inbox straight away. */
export function submitIdea(user: User, input: NewIdeaInput): Idea {
  const allowed = canSubmitIdea(user);
  if (!allowed.ok) throw new Error(allowed.why);
  const title = input.title.trim();
  if (title.length < 5) throw new Error("Write the idea in one line (at least 5 characters).");
  if (input.evidence.trim().length < 10) throw new Error("Say what you saw that points to it (at least 10 characters).");
  if (input.priceEgp !== undefined && (!Number.isFinite(input.priceEgp) || input.priceEgp < 0)) throw new Error("The price must be a positive number.");
  const d = db();
  d.ideas = d.ideas ?? [];
  const idea: Idea = {
    id: nextIdeaId(d.ideas),
    title,
    category: input.category,
    kind: "submitted",
    source: input.source,
    evidence: input.evidence.trim(),
    priceEgp: input.priceEgp || undefined,
    needs: input.needs,
    submittedBy: user.id,
    submittedAt: nowIso(),
    status: "open",
  };
  d.ideas.push(idea);
  d.audit.push(event({ actor: `user:${user.id}`, action: "Submitted an idea", ideaId: idea.id, details: `${title}. Source: ${input.source.replace(/_/g, " ")}.` }));
  scoutIdeas(d);
  save(d);
  return idea;
}

/** When Claude is connected, Scout rewrites the card's "why now" in plain words (numbers unchanged). Logged. */
export async function polishScoutCard(ideaId: string): Promise<void> {
  const d = db();
  const idea = d.ideas?.find((i) => i.id === ideaId);
  if (!idea?.scoutCard || !isPickable(idea)) return;
  const polished = await polishWhyNow(idea, idea.scoutCard);
  if (polished.source !== "ai") return;
  idea.scoutCard = { ...idea.scoutCard, ...polished };
  d.audit.push(event({ actor: "agent:scout", action: "Rewrote the card's why-now with AI", ideaId, details: `Model ${polished.model}. Numbers unchanged.` }));
  save(d);
}

/**
 * The council's pick: the ONLY way a Launch Record is created (integrity: all launches come through
 * the inbox). It records the owner, the reason, the budget left and free menu slots, and is the
 * launch's bet decision (Gate 0). The launch starts in Design, linked to its idea.
 */
export function pickIdea(user: User, ideaId: string, input: PickInput): Launch {
  const d = db();
  const idea = d.ideas?.find((i) => i.id === ideaId);
  if (!idea) throw new Error(`Idea ${ideaId} not found`);
  const allowed = canPickIdea(user, idea);
  if (!allowed.ok) throw new Error(allowed.why);
  const owner = d.users.find((u) => u.id === input.ownerId);
  const invalid = validatePick(idea, input, owner);
  if (invalid) throw new Error(invalid);
  const left = budgetLeft(d);
  if (left <= 0) throw new Error("No launch budget is left this quarter. Finance can raise it in Rules.");
  const slots = freeMenuSlots(d);

  const category = (idea.category ?? input.category)!;
  const priceEgp = (input.priceEgp ?? idea.priceEgp)!;
  const spec: Spec = { ...sketchSpec({ ...idea, priceEgp }, d.limits.categories[category]), description: idea.evidence ? `${idea.title}. ${idea.evidence}` : idea.title, targetCustomer: "", prepSeconds: 0 };
  const t = computeTier(spec, d.limits.categories[category]);
  const at = nowIso();
  const maxNum = d.launches.reduce((m, l) => Math.max(m, Number(l.id.replace(/\D/g, "")) || 0), 0);
  const id = `L-${String(maxNum + 1).padStart(3, "0")}`;
  const gates = emptyGates();
  gates.G0 = {
    gate: "G0",
    status: "passed",
    round: 1,
    proposedBy: owner!.id,
    proposedAt: at,
    proposalReason: input.reason.trim(),
    approvals: [{ id: newId("ap"), round: 1, userId: user.id, role: user.role, decision: "approve", reason: input.reason.trim(), recordVersion: 1, at }],
    decidedAt: at,
  };
  const launch: Launch = {
    id,
    ideaId: idea.id,
    name: input.name?.trim() || idea.title,
    category,
    ownerId: owner!.id,
    stage: "design",
    gates,
    spec,
    tier: t.tier,
    tierReasons: t.reasons,
    version: 1,
    createdAt: at,
    updatedAt: at,
  };
  d.launches.push(launch);
  idea.status = "picked";
  idea.councilMonth = councilMonthOf(at);
  idea.launchId = id;
  idea.pick = { ownerId: owner!.id, reason: input.reason.trim(), decidedBy: user.id, role: user.role, at, budgetLeftEgp: left, freeMenuSlots: slots };
  const checked = `Budget left this quarter ${egp(left)}; ${slots} free menu slot${slots === 1 ? "" : "s"}.`;
  d.audit.push(event({ actor: `user:${user.id}`, action: "Council picked the idea", ideaId: idea.id, launchId: id, details: `${idea.title} → ${id}. Owner: ${owner!.name}. ${checked}`, reason: input.reason.trim() }, at));
  d.audit.push(
    event({ actor: `user:${user.id}`, action: "Gate 0 passed: council pick", launchId: id, ideaId: idea.id, recordVersion: 1, details: `Created in Design from idea ${idea.id}. ${checked}`, reason: input.reason.trim() }, at),
  );
  d.audit.push(event({ actor: "agent:tiering", action: `Set tier ${t.tier}`, launchId: id, recordVersion: 1, details: t.reasons.join("; ") }, at));
  refreshFinance(d, launch);
  refreshCapacity(d, launch);
  scoutIdeas(d);
  save(d);
  return launch;
}

// ---------- Web research (milestone 13): on request, cited, costed ----------

/** Research runs in progress, by idea or launch: one at a time each, so a double click can't pay twice. */
const researchBusy: Set<string> = ((g as { __researchBusy?: Set<string> }).__researchBusy ??= new Set());

export interface ResearchDeps {
  search?: SearchWeb;
  connected?: boolean;
}

export interface ResearchOutcome {
  ok: boolean;
  message: string;
}

/** Runs one research request and logs it with its cost, whatever the result. Returns the research to keep, if any. */
async function runResearch(
  user: User,
  key: string,
  req: SearchRequest,
  log: { actor: "agent:scout" | "agent:forecaster" | "agent:formulator"; ideaId?: string; launchId?: string; recordVersion?: number; what: string },
  deps: ResearchDeps,
): Promise<{ research?: WebResearch; outcome: ResearchOutcome }> {
  const connected = deps.connected ?? aiConnected();
  if (!connected) return { outcome: { ok: false, message: "Web research needs Claude, and AI isn't connected. Nothing was invented in its place." } };
  if (researchBusy.has(key)) return { outcome: { ok: false, message: "Research is already running for this. Wait for it to finish." } };
  researchBusy.add(key);
  let reply: SearchReply;
  try {
    reply = await (deps.search ?? searchWebWithClaude)(req);
  } finally {
    researchBusy.delete(key);
  }
  const at = nowIso();
  const usage = reply.usage ? toAiUsage(user.id, reply.model, reply.usage) : undefined;
  const { findings, summary } = reply.ok ? toFindings(reply, todayIso()) : { findings: [], summary: "" };
  const research: WebResearch | undefined = findings.length
    ? { findings, summary, at, model: reply.model, costUsd: usage?.costUsd ?? 0, askedBy: user.id }
    : undefined;
  const result = research
    ? `${findings.length} cited finding${findings.length === 1 ? "" : "s"}.`
    : reply.ok
      ? "No cited findings, so nothing was added."
      : `No research: ${reply.error ?? "unknown error"}.`;
  const cost = usage ? ` Cost ${usd(usage.costUsd)} (${reply.model}, ${usage.webSearches ?? 0} searches, ${usage.inputTokens} in / ${usage.outputTokens} out incl. thinking).` : "";
  const d = db();
  d.audit.push(
    event({
      actor: log.actor,
      action: "Researched the web",
      ideaId: log.ideaId,
      launchId: log.launchId,
      recordVersion: log.recordVersion,
      details: `Asked by ${user.name} for ${log.what}. ${result}${cost}${research ? ` Sources: ${findings.map((f) => f.url).join("; ")}` : ""}`,
      ...(usage ? { aiUsage: usage } : {}),
    }),
  );
  save(d);
  return { research, outcome: { ok: !!research, message: result } };
}

/** Scout researches an idea on the web (trends worldwide and in Egypt, online buzz, similar launches). */
export async function researchIdea(ideaId: string, user: User, deps: ResearchDeps = {}): Promise<ResearchOutcome> {
  const d = db();
  const idea = d.ideas?.find((i) => i.id === ideaId);
  if (!idea) throw new Error(`Idea ${ideaId} not found`);
  const allowed = canResearchIdea(user, idea);
  if (!allowed.ok) throw new Error(allowed.why);
  const { research, outcome } = await runResearch(user, `idea:${ideaId}`, ideaResearchRequest(idea), { actor: "agent:scout", ideaId, what: idea.title }, deps);
  if (research && idea.scoutCard) {
    idea.scoutCard = { ...idea.scoutCard, research };
    save(db());
  }
  return outcome;
}

/** Forecaster researches how similar launches did elsewhere. The Launch Owner asks, as for the forecast itself. */
export async function researchForecast(launchId: string, user: User, deps: ResearchDeps = {}): Promise<ResearchOutcome> {
  const d = db();
  const launch = findLaunch(d, launchId);
  designAgentAllowed(user, launch);
  if (!launch.forecastDraft) throw new Error("Ask the Forecaster for an estimate first.");
  const { research, outcome } = await runResearch(
    user,
    `launch:${launchId}`,
    forecastResearchRequest(launch),
    { actor: "agent:forecaster", launchId, recordVersion: launch.version, what: `${launch.name} (${launch.id})` },
    deps,
  );
  if (research && launch.forecastDraft) {
    launch.forecastDraft = { ...launch.forecastDraft, research };
    save(db());
  }
  return outcome;
}

// ---------- "Waiting for you" (milestone 10): computed from the records, never stored ----------

/** Every item waiting for this person, oldest first. Same rules as the assistant's answer. */
export function listWaiting(user: User): WaitingItem[] {
  const d = db();
  return waitingFor(user, { launches: d.launches, ideas: d.ideas ?? [], ctxFor: (l: Launch) => gateCtx(d, l) });
}

// ---------- "Ask the Launch Engine" assistant (Level 1: read and explain) ----------

/** People with an AI answer still running: one at a time each, so two questions can't both spend the same allowance. */
const assistantBusy: Set<string> = ((g as { __assistantBusy?: Set<string> }).__assistantBusy ??= new Set());

/** The viewer's assistant allowance today (CEO rule on the Rules page), summed from the audit log. */
export function assistantAllowance(user: User): { capUsd: number; spentUsd: number } {
  const d = db();
  return { capUsd: ruleValue(d.limits.quarter, "assistantDailyCapUsd"), spentUsd: spentOn(d.audit, user.id, todayIso()) };
}

const ANSWER_KIND_LOG: Record<AssistantAnswer["kind"], string> = {
  rules: "Rule-based answer (not AI)",
  ai: "AI answer",
  not_connected: "No AI answer",
  capped: "AI allowance used up",
};

/** Answers a question from the records for the viewer's role. Every question and answer is logged, with its cost. Never writes a record. */
export async function askAssistant(user: User, question: string, pageLaunchId?: string, deps: AssistantDeps = {}): Promise<AssistantAnswer> {
  const q = question.trim().slice(0, 500);
  if (q.length < 3) throw new Error("Ask a question.");
  const d = db();
  const world = { launches: d.launches, ideas: d.ideas ?? [], ctxFor: (l: Launch) => gateCtx(d, l) };
  const budget = { ...assistantAllowance(user), busy: assistantBusy.has(user.id) };
  const claimed = !budget.busy;
  if (claimed) assistantBusy.add(user.id);
  let a: AssistantAnswer;
  try {
    a = await answer(user, q, world, pageLaunchId, budget, deps);
  } finally {
    if (claimed) assistantBusy.delete(user.id);
  }
  const launchId = findLaunchForQuestion(q, d.launches, pageLaunchId)?.id;
  const cost = a.cost ? ` Cost ${usd(a.cost.costUsd)} (${a.cost.model}, ${a.cost.usage.inputTokens} in / ${a.cost.usage.outputTokens} out incl. thinking).` : "";
  const today = a.allowance ? ` Today ${usd(a.allowance.spentUsd)} of ${usd(a.allowance.capUsd)}.` : "";
  d.audit.push(
    event({
      actor: "agent:assistant",
      action: "Answered a question",
      launchId,
      details: `Asked by ${user.name} (${user.role.replace(/_/g, " ")}): "${q}". ${ANSWER_KIND_LOG[a.kind]}.${cost}${today} Sources: ${a.sources.join("; ") || "none"}. Answer: ${a.text.replace(/\s+/g, " ").slice(0, 300)}`,
      ...(a.cost ? { aiUsage: toAiUsage(user.id, a.cost.model, a.cost.usage) } : {}),
    }),
  );
  save(d);
  return a;
}

// ---------- Design agents: Formulator and Forecaster (Level 1, the Launch Owner applies) ----------

function designAgentAllowed(user: User, launch: Launch) {
  if (!canEditSpec(user, launch)) throw new Error(launch.lockedAt ? "The record is locked at Spec lock." : "Only a Launch Owner asks the Design agents.");
  if (launch.stage !== "design") throw new Error("The Design agents work in the Design stage.");
}

/** Formulator drafts the recipe, cost and three price options. Logged as agent:formulator. */
export function askFormulator(launchId: string, user: User) {
  const d = db();
  const launch = findLaunch(d, launchId);
  designAgentAllowed(user, launch);
  const sources = loadSources();
  // The persona from Scout's card; for ideas carded before milestone 13, match it now.
  const idea = d.ideas?.find((i) => i.id === launch.ideaId);
  const match = idea?.scoutCard?.persona ? undefined : matchPersona(sources, `${launch.name} ${idea?.evidence ?? ""}`, launch.category);
  const persona = idea?.scoutCard?.persona ?? (match ? { name: match.persona.name, why: match.why, source: match.source } : undefined);
  const draft = draftFormulation(launch, d.launches.filter((l) => l.id !== launchId), d.limits.categories[launch.category], {
    sources,
    ...(persona ? { persona: { name: persona.name, why: persona.why, source: persona.source } } : {}),
  });
  const research = launch.formulatorDraft?.research;
  launch.formulatorDraft = { ...draft, ...(research ? { research } : {}), generatedAt: nowIso() };
  const opts = (draft.recipeOptions ?? [])
    .map((o, i) => `${i === draft.recommended ? "Recommended: " : ""}${o.label} (cost ${egp(o.costEgp)}, impact ${o.impact.score}, ease ${o.ease.score}${o.withinCostLimit ? "" : ", over the cost limit"})`)
    .join("; ");
  d.audit.push(
    event({
      actor: "agent:formulator",
      action: "Drafted the recipe and price options",
      launchId,
      recordVersion: launch.version,
      details: `Asked by ${user.name}. ${opts || `${draft.ingredients.length} ingredients, cost ${egp(draft.costEgp)} per unit`}. Prices for the recommended recipe: ${draft.priceOptions.map((p) => `${p.label} ${egp(p.priceEgp)} (${p.marginPct}%)`).join(", ")}. Case against: ${(draft.caseAgainst ?? []).join(" ")} AI draft; the Launch Owner chooses the recipe and the price. Source: ${draft.source}.`,
    }),
  );
  save(d);
}

/**
 * The Launch Owner applies the Formulator draft: one of its recipes (the recommended one by default) and one of
 * that recipe's price options, or today's price. The recipe's prep method goes on the Spec.
 */
export function applyFormulation(launchId: string, user: User, priceOption: number | "keep", recipeOption?: number) {
  const launch = getLaunch(launchId);
  if (!launch) throw new Error(`Launch ${launchId} not found`);
  designAgentAllowed(user, launch);
  const draft = launch.formulatorDraft;
  if (!draft || draft.appliedAt) throw new Error("Ask the Formulator for a new draft first.");
  if (draft.recordVersion !== launch.version) throw new Error("The record changed since this draft. Ask the Formulator again.");
  const recipes = draft.recipeOptions;
  const ri = recipeOption ?? draft.recommended ?? 0;
  const recipe = recipes?.[ri];
  if (recipes && !recipe) throw new Error("Choose one of the Formulator's recipes.");
  const chosen = recipe ?? { label: "Recipe", ingredients: draft.ingredients, equipment: draft.equipment, prepSeconds: draft.prepSeconds, costEgp: draft.costEgp, priceOptions: draft.priceOptions, prepMethod: draft.prepMethod ?? [] };
  const option = priceOption === "keep" ? undefined : chosen.priceOptions[priceOption];
  if (priceOption !== "keep" && !option) throw new Error("Choose one of the three price options, or keep today's price.");
  return applyChange(launchId, user, "Applied the Formulator draft", (l) => {
    l.spec.ingredients = chosen.ingredients.map((i) => ({ ...i }));
    l.spec.equipment = chosen.equipment.map((e) => ({ ...e }));
    if (!l.spec.prepSeconds) l.spec.prepSeconds = chosen.prepSeconds;
    if (chosen.prepMethod.length) l.spec.prepMethod = [...chosen.prepMethod];
    if (option) l.spec.proposedPriceEgp = option.priceEgp;
    l.formulatorDraft = { ...draft, appliedAt: nowIso(), appliedBy: user.id };
    const which = recipe ? `Recipe: ${recipe.label}${ri === draft.recommended ? " (recommended)" : " (not the recommended one)"}. ` : "";
    return `${which}${chosen.ingredients.length} ingredients, cost ${egp(chosen.costEgp)} per unit. ${option ? `Price chosen by the owner: ${option.label} ${egp(option.priceEgp)}.` : `Price kept at ${egp(l.spec.proposedPriceEgp)}.`}`;
  }, {});
}

/** Formulator researches recipes for this product on the web (cited). The Launch Owner asks. */
export async function researchRecipe(launchId: string, user: User, deps: ResearchDeps = {}): Promise<ResearchOutcome> {
  const d = db();
  const launch = findLaunch(d, launchId);
  designAgentAllowed(user, launch);
  if (!launch.formulatorDraft) throw new Error("Ask the Formulator for a draft first.");
  const { research, outcome } = await runResearch(
    user,
    `recipe:${launchId}`,
    recipeResearchRequest(launch),
    { actor: "agent:formulator", launchId, recordVersion: launch.version, what: `recipes for ${launch.name} (${launch.id})` },
    deps,
  );
  if (research && launch.formulatorDraft) {
    launch.formulatorDraft = { ...launch.formulatorDraft, research };
    save(db());
  }
  return outcome;
}

/** Forecaster estimates units per store per day from comparables. Logged as agent:forecaster. */
export function askForecaster(launchId: string, user: User) {
  const d = db();
  const launch = findLaunch(d, launchId);
  designAgentAllowed(user, launch);
  const draft = draftForecast(launch, d.launches, d.limits.categories[launch.category].minMarginPct, todayIso(), {
    sources: loadSources(),
    sampleStoreCount: d.stores.length,
  });
  const research = launch.forecastDraft?.research;
  launch.forecastDraft = { ...draft, ...(research ? { research } : {}), generatedAt: nowIso() };
  const t = draft.totals;
  const totalsText = t
    ? ` Pilot: ${t.pilotUnits.toLocaleString("en-US")} units, ${egp(t.pilotNetSalesEgp)} net sales. A month on ${t.rolloutStores} stores: ${t.monthlyUnits.toLocaleString("en-US")} units, ${egp(t.monthlyNetSalesEgp)}.`
    : "";
  d.audit.push(
    event({
      actor: "agent:forecaster",
      action: "Drafted a forecast",
      launchId,
      recordVersion: launch.version,
      details: `Asked by ${user.name}. ${draft.unitsPerStorePerDay} units per store per day (range ${draft.low}–${draft.high}).${totalsText} ${draft.method} Source: ${draft.source}.`,
    }),
  );
  save(d);
}

export function applyForecast(launchId: string, user: User) {
  const launch = getLaunch(launchId);
  if (!launch) throw new Error(`Launch ${launchId} not found`);
  designAgentAllowed(user, launch);
  const draft = launch.forecastDraft;
  if (!draft || draft.appliedAt) throw new Error("Ask the Forecaster for a new estimate first.");
  return applyChange(launchId, user, "Applied the Forecaster estimate", (l) => {
    const before = l.spec.forecastUnitsPerStorePerDay;
    l.spec.forecastUnitsPerStorePerDay = draft.unitsPerStorePerDay;
    l.forecastDraft = { ...draft, appliedAt: nowIso(), appliedBy: user.id };
    return `Forecast ${before} → ${draft.unitsPerStorePerDay} units per store per day (range ${draft.low}–${draft.high}).`;
  }, {});
}

/** End of the monthly council: ideas not picked carry over to next month. Logged. */
export function closeCouncilMonth(user: User): number {
  const allowed = canCloseCouncil(user);
  if (!allowed.ok) throw new Error(allowed.why);
  const d = db();
  const month = councilMonthOf(nowIso());
  const open = (d.ideas ?? []).filter((i) => isPickable(i) && i.councilMonth !== month);
  for (const i of open) {
    i.status = "carried_over";
    i.councilMonth = month;
  }
  d.audit.push(
    event({
      actor: `user:${user.id}`,
      action: `Closed the ${month} Launch Council`,
      details: open.length ? `Carried over to next month: ${open.map((i) => `${i.id} ${i.title}`).join("; ")}.` : "No ideas left to carry over.",
    }),
  );
  scoutIdeas(d);
  save(d);
  return open.length;
}

/** The portfolio raises gaps into the inbox as prompts (each once). Runs with the timers. */
function raisePortfolioPrompts(d: Db): boolean {
  d.ideas = d.ideas ?? [];
  const prompts = portfolioPrompts(d.launches, d.ideas, d.limits.quarter.menuSlots, todayIso());
  for (const p of prompts) {
    const idea: Idea = {
      id: nextIdeaId(d.ideas),
      title: p.title,
      category: p.category,
      kind: "portfolio_prompt",
      source: "portfolio_gap",
      evidence: p.evidence,
      submittedBy: "system",
      submittedAt: nowIso(),
      status: "open",
      promptKey: p.key,
    };
    d.ideas.push(idea);
    d.audit.push(event({ actor: "system", action: "Portfolio prompt raised", ideaId: idea.id, details: `${p.title}. ${p.evidence}` }));
  }
  if (prompts.length) scoutIdeas(d);
  return prompts.length > 0;
}

/** Demo helper: reload the sample launches. The audit log is append-only, so earlier entries are kept. */
export function resetToSample(user: User) {
  const old = g.__launchDb?.audit ?? [];
  const fresh = fromSeed();
  // Spot-check results are history too (they set agent autonomy), so they survive a reset.
  fresh.spotChecks = g.__launchDb?.spotChecks;
  fresh.audit = [
    ...old,
    event({ actor: `user:${user.id}`, action: "Reset demo data", details: "Reloaded the sample launches. Earlier log entries are kept." }),
    ...fresh.audit,
  ];
  g.__launchDb = fresh;
  save(fresh);
}
