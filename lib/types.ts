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
  | "ceo"
  /** Manages users and roles only. Never edits launch data. */
  | "admin";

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
  /** Who it is for, written at Find & bet. */
  targetCustomer?: string;
  /** Extra prep time this item adds at the station, in seconds. Checked by the Ops capacity agent. */
  prepSeconds?: number;
  /** Step-by-step preparation method (milestone 14): feeds the standards and the Training pack. */
  prepMethod?: string[];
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
  /** Launch cost the override was granted for (budget check). */
  launchCostEgp?: number;
  /** The failing checks this override covers. A new failing check (e.g. the budget) is not covered. */
  blockedItems?: string[];
}

export interface FinanceCheck {
  result: "pass" | "block";
  items: FinanceCheckItem[];
  costEgp: number;
  marginPct: number;
  priceEgp: number;
  /** Capex plus pilot stock, checked against the quarter's launch budget. */
  launchCostEgp?: number;
  checkedAt: string;
  recordVersion: number;
  override?: FinanceOverride;
}

/** Ops capacity agent result. Only an Ops Excellence person overrides a block (integrity rule 8). */
export interface CapacityCheck {
  result: "pass" | "block";
  items: FinanceCheckItem[];
  recordVersion: number;
  checkedAt: string;
  override?: { userId: string; reason: string; at: string; recordVersion: number; signature: string };
}

/** Taking a product off after Stop (Gate 3) or Kill (Gate 4): each task is done by its team. */
export interface CloseOutTask {
  key: "deactivate" | "clear_stock";
  label: string;
  role: Role;
  dueDate: string;
  doneBy?: string;
  doneAt?: string;
}

/** G0 is the bet decision at Find & bet (commit to develop). */
export type GateId = "G0" | "G1" | "G2" | "G3" | "G4";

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
  /** A seat objected to the written round: it becomes a 30-minute council meeting. Others are notified. */
  meeting?: {
    round: number;
    userId: string;
    role?: Role;
    reason: string;
    at: string;
    /** Tier 2: the 24-hour written window passed with seats still open, so the system called the meeting. */
    overdue?: boolean;
  };
  /** No decision 48 hours after the objection: escalated to the CEO. */
  escalatedAt?: string;
  /** The CEO's call on a deadlock. Clears every seat except Quality, whose food-safety say stays absolute. */
  ceoResolution?: { round: number; userId: string; decision: "approve" | "reject"; reason: string; at: string };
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
  /** The reviewing team edited the agent's draft before approving. Logged. */
  editedBy?: string;
  editedAt?: string;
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

/** Where an idea came from. Customer feedback includes Talabat reviews. */
export type IdeaSource =
  | "sales_data"
  | "customer_feedback"
  | "store_staff"
  | "seasonal_calendar"
  | "supplier"
  | "competitor"
  | "portfolio_gap";

/** A number on a Scout card, with where it came from (integrity rule 7). */
export interface SourcedText {
  text: string;
  source: string;
}

/** One cited web finding (milestone 13). Never shown without its link and date. */
export interface ResearchFinding {
  text: string;
  title: string;
  url: string;
  /** Publication or page date when the page gives one, else the date it was read. */
  date: string;
}

/** A web research run by an agent: what it found, when, and what it cost (logged with aiUsage). */
export interface WebResearch {
  findings: ResearchFinding[];
  /** One or two sentences on what the findings add up to, citing only the findings. */
  summary: string;
  at: string;
  model: string;
  costUsd: number;
  askedBy: string;
}

/** Scout agent's card for an idea (Level 1, draft only). It ranks; the council picks. */
export interface ScoutCard {
  whyNow: string;
  evidence: SourcedText[];
  provisionalTier: Tier;
  provisionalTierReasons: string[];
  salesRange: { low: number; high: number; unit: string; source: string };
  marginRangePct: { low: number; high: number; source: string };
  caseAgainst: string[];
  cannibalisationRisk: { level: "low" | "medium" | "high"; text: string; source: string };
  /**
   * Milestone 13: what it could add to gross profit per month if rolled out to every store, after cannibalisation.
   * The ranking uses the middle of this range.
   */
  grossProfit?: { lowEgp: number; highEgp: number; midEgp: number; method: string; source: string };
  /** The persona it's most for, from the persona artifact; missing when nobody clearly wants it or personas aren't connected. */
  persona?: { id: string; name: string; why: string; source: string };
  /** Cited web research, run on request. Kept when the card's numbers are rebuilt. */
  research?: WebResearch;
  /** Score for the ranking: thousand EGP of net gross profit per month (milestone 13). */
  score: number;
  rank: number;
  rankReasons: string[];
  preparedBy: "agent:scout";
  source: "ai" | "template";
  model?: string;
  fallbackReason?: string;
  generatedAt: string;
}

/** Formulator agent's draft (Design, Level 1). The Launch Owner applies it and picks the price; the agent never sets it. */
export type PriceOption = { label: string; priceEgp: number; marginPct: number; inBand: boolean };

/** A score out of 100 with the reasons behind it, so the owner can see how it was worked out. */
export interface Score {
  score: number;
  reasons: string[];
}

/** One candidate recipe the Formulator scored (milestone 14). */
export interface RecipeOption {
  label: string;
  /** One line on what makes this option different. */
  summary: string;
  ingredients: Ingredient[];
  equipment: Equipment[];
  prepSeconds: number;
  costEgp: number;
  /** Cost per unit stays at or under Finance's limit for the category. */
  withinCostLimit: boolean;
  priceOptions: PriceOption[];
  impact: Score;
  ease: Score;
  /** New ingredients, suppliers and equipment: each one counts toward the tier. */
  newItems: string[];
  prepMethod: string[];
}

export interface FormulatorDraft {
  /** The recommended recipe (kept at the top level so older drafts still read). */
  ingredients: Ingredient[];
  equipment: Equipment[];
  prepSeconds: number;
  costEgp: number;
  priceOptions: PriceOption[];
  notes: string[];
  source: string;
  /** Milestone 14: the scored candidates, which one the Formulator recommends, and the case against it. */
  recipeOptions?: RecipeOption[];
  recommended?: number;
  caseAgainst?: string[];
  /** Finance's limit: the most a unit may cost and still make the minimum margin at the top of the price band. */
  costLimit?: { maxEgp: number; source: string };
  /** Who the recipe is built for (the idea's persona). */
  persona?: { name: string; why: string; source: string };
  prepMethod?: string[];
  research?: WebResearch;
  preparedBy: "agent:formulator";
  recordVersion: number;
  generatedAt: string;
  appliedAt?: string;
  appliedBy?: string;
}

/** Forecaster agent's estimate (Design, Level 1), with its method shown. The Launch Owner applies it before Spec lock. */
export interface ForecastDraft {
  unitsPerStorePerDay: number;
  low: number;
  high: number;
  /** launchId is missing for a product from Zaki (a real item on the till, not a launch in this app). */
  comparables: { launchId?: string; name: string; units: number; basis: string }[];
  adjustments: { label: string; pct: number }[];
  method: string;
  source: string;
  /** Milestone 13: total sales for the pilot and a month on every store, net of VAT. */
  totals?: {
    pilotStores: number;
    pilotDays: number;
    pilotUnits: number;
    pilotNetSalesEgp: number;
    rolloutStores: number;
    monthlyUnits: number;
    monthlyNetSalesEgp: number;
    source: string;
  };
  /** Milestone 13: units × recipe, per ingredient, for the pilot and a month of rollout. */
  materials?: { ingredient: string; unit: string; perUnit: number; pilotQty: number; monthlyQty: number; isNew: boolean }[];
  /** Cited web research on similar launches elsewhere, run on request. */
  research?: WebResearch;
  preparedBy: "agent:forecaster";
  recordVersion: number;
  generatedAt: string;
  appliedAt?: string;
  appliedBy?: string;
}

/** Studio agent's image and video brief (Prepare, Level 1). Marcom approves; the agent never publishes. */
export interface StudioBrief {
  content: string;
  source: "ai" | "template";
  model?: string;
  preparedBy: "agent:studio";
  /** The approved Marcom pack draft it was written from. A newer Marcom pack makes it out of date. */
  marcomDraftNumber: number;
  recordVersion: number;
  draftNumber: number;
  generatedAt: string;
  status: "draft" | "approved" | "changes_requested";
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
}

export type SetupSystem = "ERP" | "POS" | "Cilantro app" | "Talabat";

/** Setup agent's change list (Level 2: act after approval). Simulated until there is system access. */
export interface SetupChangeList {
  id: string;
  /** "pilot": the test stores before Go-live. "area": one rollout area, one week. */
  phase: "pilot" | "area";
  area?: number;
  week?: number;
  /** The first day the change may take effect (YYYY-MM-DD). */
  effectiveDate: string;
  changes: { system: SetupSystem; action: string; storeIds: string[] }[];
  /** Stores the plan approves for this list. Applying anything outside them is refused. */
  approvedStoreIds: string[];
  preparedBy: "agent:setup";
  requestedBy: string;
  recordVersion: number;
  preparedAt: string;
  status: "prepared" | "applied" | "rejected";
  approvedBy?: string;
  approvedAt?: string;
  appliedAt?: string;
  rejectedBy?: string;
  rejectedReason?: string;
}

/** Guardian agent's flag (Level 3: act and report). Quality or Ops decides what to do; the agent never pulls a product. */
export interface GuardianFlag {
  id: string;
  kind: "complaints" | "stock" | "audit";
  storeId: string;
  /** On-menu day the data is from. */
  day: number;
  evidence: string;
  standard: string;
  source: string;
  /** The team that deals with it. */
  ownerRole: Role;
  raisedAt: string;
  status: "open" | "resolved";
  resolvedBy?: string;
  resolvedAt?: string;
  note?: string;
}

/** The monthly Launch Council's pick. It is the launch's bet decision (Gate 0). */
export interface IdeaPick {
  ownerId: string;
  reason: string;
  decidedBy: string;
  role: Role;
  at: string;
  budgetLeftEgp: number;
  freeMenuSlots: number;
}

export interface Idea {
  id: string;
  title: string;
  /** Missing for some portfolio prompts; the council sets it when it picks. */
  category?: Category;
  kind: "submitted" | "portfolio_prompt";
  source: IdeaSource;
  evidence: string;
  /** The submitter's rough menu price (EGP, with VAT). The council sets one at the pick if missing. */
  priceEgp?: number;
  /** What the submitter thinks it needs. Scout uses these for the provisional tier. */
  needs?: { newEquipment?: boolean; newIngredient?: boolean; newCategory?: boolean };
  /** userId, or "system" for a portfolio prompt. */
  submittedBy: string;
  submittedAt: string;
  scoutCard?: ScoutCard;
  status: "open" | "picked" | "carried_over";
  /** "YYYY-MM": the last council that reviewed it. */
  councilMonth?: string;
  pick?: IdeaPick;
  launchId?: string;
  /** Portfolio prompts only: stops the same prompt being raised twice. */
  promptKey?: string;
}

export interface Launch {
  id: string;
  /** The picked idea this launch came from. Every launch has one (all launches come through the inbox). */
  ideaId: string;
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
  capacityCheck?: CapacityCheck;
  /** IT confirmed the product is set up on POS and the app for the pilot stores. */
  published?: { userId: string; at: string; channels: string[] };
  closeOut?: CloseOutTask[];
  /** W7: Tasting Team result, recorded by the Launch Owner. */
  tasteTest?: { result: "good" | "rework" | "reject"; note: string; date: string; recordedBy: string };
  /** W8: customer test (CRM), recorded by the Launch Owner. Score out of 10. */
  customerTest?: { score: number; people: number; note: string; date: string; recordedBy: string };
  /** Go-live earlier than the stores' notice period. Launch Owner, with a reason; logged. */
  urgent?: { userId: string; reason: string; at: string };
  /** W18: reminders the Pilot Analyst sent the Launch Owner (days left). */
  pilotReminders?: { daysLeft: number; at: string }[];
  /** An agent below its starting autonomy: a person in the owning team confirms its result before it counts. */
  agentConfirmations?: { agent: string; basis: string; userId: string; at: string }[];
  /** Milestone 7 Design agents: drafts the Launch Owner can apply. */
  formulatorDraft?: FormulatorDraft;
  forecastDraft?: ForecastDraft;
  /** Studio agent's image and video brief, after the Marcom pack is approved. */
  studioBrief?: StudioBrief;
  /** Milestone 8: Setup agent change lists (pilot set-up, then one per rollout area). */
  setup?: SetupChangeList[];
  /** Milestone 8: Guardian agent flags, and the last on-menu day it checked. */
  guardianFlags?: GuardianFlag[];
  guardianCheckedDay?: number;
  /** Launch budget spent, recorded each time Gate 1 passes (capex once; pilot stock per pilot). */
  budgetSpend?: { at: string; capexEgp: number; pilotStockEgp: number }[];
  version: number;
  /** The record (recipe, price) freezes at Gate 1. Iterate reopens it. */
  lockedAt?: string;
  /** Pilot targets, control stores and stop rule freeze at Gate 1 and stay frozen through Iterate; only the CEO changes them. */
  thresholdsLockedAt?: string;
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
  /** Ops Excellence: most extra prep time one item may add. */
  maxPrepSeconds?: number;
  /** IT: working days between Gate 1 and the pilot start, so stores get notice. */
  noticeWorkingDays?: number;
  /** Supply Chain: days of stock the rollout order covers. */
  stockCoverDays?: number;
  /** Quality: complaints per 1,000 units a product may not go above to scale. */
  complaintsBaselinePer1000?: number;
  /** CEO: most the assistant may spend on Claude per employee per Cairo day (USD). */
  assistantDailyCapUsd?: number;
}

/** What one Claude call cost, recorded on its audit event; daily spend is summed from the log. */
export interface AiUsage {
  /** Whose allowance it counts against. */
  userId: string;
  model: string;
  inputTokens: number;
  /** Includes thinking tokens, which are billed as output. */
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  /** Web searches billed on this call (agent research). */
  webSearches?: number;
  costUsd: number;
}

/** Monthly spot-check: Finance or Quality marks a sampled agent output. An error lowers that agent's autonomy. */
export interface SpotCheck {
  id: string;
  month: string;
  eventId: string;
  agent: string;
  verdict: "correct" | "error";
  note: string;
  userId: string;
  at: string;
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
  /** The person's role when they acted ("agent" or "system" otherwise). */
  role?: Role | "agent" | "system";
  action: string;
  launchId?: string;
  ideaId?: string;
  recordVersion?: number;
  details: string;
  reason?: string;
  /** Set when the action was a Claude call (milestone 12 cost cap). */
  aiUsage?: AiUsage;
}
