import type { Category, GateStatus, Role, Stage, ThresholdMetric, Tier } from "@/lib/types";

export const METRIC_LABEL: Record<ThresholdMetric, string> = {
  uplift_vs_control_pct: "Sales uplift vs control stores (%)",
  attachment_pct: "Attachment rate (%)",
  units_per_store_day: "Units per store per day",
  complaints_per_1000: "Complaints per 1,000 units",
};

export const GATE_STATUS_LABEL: Record<GateStatus, string> = {
  not_started: "Not submitted",
  in_review: "In review",
  passed: "Passed",
  vetoed: "Stopped by veto",
  waiting_exception: "With the CEO",
};

export const CATEGORY_LABEL: Record<Category, string> = {
  hot_beverage: "Hot drink",
  cold_beverage: "Cold drink",
  food: "Food",
  bakery: "Bakery",
  dessert: "Dessert",
};

/** Brand rule: green means food only, blue means cold drinks only. */
export const CATEGORY_DOT: Record<Category, string> = {
  hot_beverage: "bg-coffee",
  cold_beverage: "bg-cold",
  food: "bg-food",
  bakery: "bg-food",
  dessert: "bg-food",
};

export const STAGE_LABEL: Record<Stage, string> = {
  find: "Find and bet",
  design: "Design",
  prepare: "Prepare",
  pilot: "Pilot",
  rollout: "Rollout",
  sustain: "On the menu",
  stopped: "Stopped",
  retired: "Taken off the menu",
};

export const ROLE_LABEL: Record<Role, string> = {
  launch_owner: "Launch Owner",
  ops_excellence: "Ops Excellence",
  marcom: "Marcom",
  quality: "Quality",
  finance: "Finance",
  supply: "Supply Chain",
  training: "Training",
  it_erp: "IT / ERP",
  experiment_lead: "Experiment Lead",
  ceo: "Portfolio Owner (CEO)",
  admin: "Admin",
};

export const TIER_INFO: Record<Tier, { name: string; decider: string; time: string }> = {
  1: {
    name: "Variation",
    decider: "Launch Owner and agents. Finance and Quality checks run automatically, no council meeting.",
    time: "About 7 days to pilot",
  },
  2: {
    name: "New ingredient",
    decider: "Council approves in writing within 24 hours. Quality audits any new supplier.",
    time: "About 21 days to pilot",
  },
  3: {
    name: "Bet",
    decider: "Council meeting plus the CEO.",
    time: "Planned case by case",
  },
};
