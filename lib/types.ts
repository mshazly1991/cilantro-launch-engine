export type Category = "hot_beverage" | "cold_beverage" | "food" | "bakery" | "dessert";

export type Stage = "find" | "design" | "prepare" | "pilot" | "rollout" | "sustain" | "stopped";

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

export type GateProposal = "scale" | "iterate" | "stop";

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
