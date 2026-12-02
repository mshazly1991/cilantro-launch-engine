export type Category = "hot_beverage" | "cold_beverage" | "food" | "bakery" | "dessert";

/** "stopped" = ended at Gate 3; "retired" = taken off the menu at Gate 4 (kill). */
export type Stage = "find" | "design" | "prepare" | "pilot" | "rollout" | "sustain" | "stopped" | "retired";

export type Tier = 1 | 2 | 3;

export type Role =
  | "launch_owner"
  | "ops_excellence"
  | "marcom"
  | "quality"
  | "finance"
  | "supply"
  | "training"
  | "it_erp"
  | "experiment_lead"
  | "ceo";

export interface User {
  id: string;
  name: string;
  role: Role;
}

export interface Store {
  id: string;
  name: string;
  area: number;
}

export interface Ingredient {
  name: string;
  isNew: boolean;
  supplier: string;
  supplierIsNew: boolean;
  qty: number;
  unit: string;
  unitCostEgp: number;
}

export interface Equipment {
  name: string;
  isNew: boolean;
}

export interface Standard {
  attribute: string;
  target: number;
  tolerance: number;
  unit: string;
}

export interface Spec {
  description: string;
  ingredients: Ingredient[];
  equipment: Equipment[];
  newCategory: boolean;
  newPartner: boolean;
  capexEgp: number;
  proposedPriceEgp: number;
  standards: Standard[];
  shelfLifeHours: number;
  forecastUnitsPerStorePerDay: number;
}

export type ThresholdMetric =
  | "uplift_vs_control_pct"
  | "attachment_pct"
  | "units_per_store_day"
  | "complaints_per_1000";

export interface Threshold {
  metric: ThresholdMetric;
  operator: ">=" | "<=";
  value: number;
}

export interface PilotDesign {
  testStoreIds: string[];
  controlStoreIds: string[];
  startDate: string;
  durationDays: number;
  thresholds: Threshold[];
  stopRule: string;
}

export interface FinanceCheckItem {
  label: string;
  ok: boolean;
  detail: string;
}

/** Only a person with the Finance role can create one (integrity rule 8). */
export interface FinanceOverride {
  userId: string;
  reason: string;
  at: string;
  recordVersion: number;
  /** The numbers the override was granted for. If they change, the override lapses. */
  marginPct: number;
  priceEgp: number;
}

export interface FinanceCheck {
  result: "pass" | "block";
  items: FinanceCheckItem[];
  costEgp: number;
  marginPct: number;
  priceEgp: number;
  checkedAt: string;
  recordVersion: number;
  override?: FinanceOverride;
}

export type GateId = "G1" | "G2" | "G3" | "G4";

export type GateStatus = "not_started" | "in_review" | "passed" | "vetoed" | "waiting_exception";

/** Gate 3: scale / iterate / stop. Gate 4: keep / fix / kill. */
export type GateProposal = "scale" | "iterate" | "stop" | "keep" | "fix" | "kill";

export type MenuDecision = "keep" | "fix" | "kill";

/** One Day-30 / Day-90 review at Gate 4. */
export interface MenuReview {
  checkpoint: number;
  daysLive: number;
  decision: MenuDecision;
  /** What the Portfolio agent proposed, for the record. */
  agentProposal: MenuDecision;
  at: string;
}

export interface Approval {
  id: string;
  round: number;
  userId: string;
  role: Role;
  decision: "approve" | "veto";
  reason: string;
  recordVersion: number;
  at: string;
  /** Only the CEO, and never for a Quality or CEO veto. */
  overruledBy?: { userId: string; reason: string; at: string };
}

export interface GateState {
  gate: GateId;
  status: GateStatus;
  /** Each submission starts a new round; only this round's approvals count. */
  round: number;
  proposedBy?: string;
  proposedAt?: string;
  proposal?: GateProposal;
  proposalReason?: string;
  approvals: Approval[];
  decidedAt?: string;
}

/** The teams that get a pack from the Brief agent before Go-live. Each is approved by a person in that team. */
export type PackTeam = "marcom" | "training" | "it_erp" | "quality" | "supply";

export type PackStatus = "draft" | "approved" | "changes_requested";

export interface TeamPack {
  team: PackTeam;
  /** Simple markdown: ## headings, - bullets, 1. steps, **bold**. */
  content: string;
  /** "ai" = written by Claude; "template" = fixed template because AI isn't connected. */
  source: "ai" | "template";
  model?: string;
  /** Always the agent. A person never approves a pack they prepared. */
  preparedBy: string;
  status: PackStatus;
  draftNumber: number;
  /** Record version the pack was drafted from. If the record changes, the pack is out of date. */
  recordVersion: number;
  generatedAt: string;
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
}

/** Scale / Iterate / Stop memo. Always carries the strongest case against its own recommendation. */
export interface ReadoutMemo {
  content: string;
  source: "ai" | "template";
  model?: string;
  preparedBy: string;
  requestedBy: string;
  recommendation: GateProposal;
  /** Pilot day the memo was written on. A memo from an earlier day is out of date. */
  pilotDay: number;
  recordVersion: number;
  generatedAt: string;
}

export interface Launch {
  id: string;
  name: string;
  category: Category;
  ownerId: string;
  stage: Stage;
  spec: Spec;
  pilotDesign?: PilotDesign;
  tier: Tier;
  tierReasons: string[];
  financeCheck?: FinanceCheck;
  gates?: Record<GateId, GateState>;
  packs?: Partial<Record<PackTeam, TeamPack>>;
  /** Gate 3 decision memo from the Pilot Readout agent. */
  memo?: ReadoutMemo;
  /** Demo only: days added to the pilot clock so a 14-day pilot can be shown in minutes. Logged. */
  pilotClockOffsetDays?: number;
  /** Set when Gate 3 decides SCALE. Day-30/90 reviews count from here. */
  rolloutStartedAt?: string;
  /** Demo only: days added to the on-menu clock. Logged. */
  liveClockOffsetDays?: number;
  reviews?: MenuReview[];
  /** Sample data only: the hidden "truth" the simulation uses for this launch. Never shown as a result. */
  sampleProfile?: { pilotFactor?: number; sustainFactor?: number };
  version: number;
  lockedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryLimits {
  minMarginPct: number;
  priceBandMinEgp: number;
  priceBandMaxEgp: number;
}

export interface QuarterLimits {
  launchBudgetEgp: number;
  menuSlots: number;
  maxLivePilotsPerArea: number;
}

export interface Limits {
  categories: Record<Category, CategoryLimits>;
  quarter: QuarterLimits;
}

/** actor is "user:<id>", "agent:<name>" or "system". Append-only. */
export interface AuditEvent {
  id: string;
  at: string;
  actor: string;
  action: string;
  launchId?: string;
  recordVersion?: number;
  details: string;
  reason?: string;
}
