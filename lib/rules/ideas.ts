/**
 * Idea Inbox and the monthly Launch Council (Stage 1, Find and bet).
 * Anyone submits ideas; the portfolio raises prompts; Scout writes a card per idea and ranks them;
 * the council picks. A pick is the only way a Launch Record is created, and it is that launch's
 * bet decision (Gate 0). These rules are enforced in the data layer, not just the UI.
 */
import type { Category, CategoryLimits, Idea, IdeaSource, Launch, Spec, Tier, User } from "@/lib/types";
import { computeTier } from "@/lib/rules/tier";
import { cairoDate } from "@/lib/rules/dates";
import { quarterOf } from "@/lib/rules/budget";
import { COUNCIL } from "@/lib/rules/gates";
import { ON_MENU } from "@/lib/rules/portfolio";

export const SOURCE_LABEL: Record<IdeaSource, string> = {
  sales_data: "Sales data",
  customer_feedback: "Customer feedback or Talabat reviews",
  store_staff: "Store staff",
  seasonal_calendar: "Seasonal calendar",
  supplier: "Supplier",
  competitor: "Competitor",
  portfolio_gap: "Portfolio gap",
};

export const IDEA_SOURCES = Object.keys(SOURCE_LABEL) as IdeaSource[];

export const PICK_REASON_MIN = 10;

/** "YYYY-MM" in Cairo: the monthly council an idea is reviewed at. */
export const councilMonthOf = (iso: string) => cairoDate(iso).slice(0, 7);

/** Anyone in the business submits ideas. The Admin manages users only. */
export function canSubmitIdea(user: User): { ok: boolean; why?: string } {
  if (user.role === "admin") return { ok: false, why: "The Admin manages users only." };
  return { ok: true };
}

export const isPickable = (idea: Idea) => idea.status === "open" || idea.status === "carried_over";

/** Who records the council's pick: a council seat, or the CEO. A provisional Tier 3 bet needs the CEO. */
/** Who may ask Scout for web research on an idea: the council and the CEO, while the idea is still in the inbox. */
export function canResearchIdea(user: User, idea: Idea): { ok: boolean; why?: string } {
  if (!isPickable(idea)) return { ok: false, why: "This idea has already been picked." };
  if (user.role !== "ceo" && !COUNCIL.includes(user.role)) return { ok: false, why: "Only the Launch Council or the CEO asks Scout for web research." };
  if (!idea.scoutCard) return { ok: false, why: "Scout hasn't written a card for this idea yet." };
  return { ok: true };
}

export function canPickIdea(user: User, idea: Idea): { ok: boolean; why?: string } {
  if (!isPickable(idea)) return { ok: false, why: "This idea has already been picked." };
  if (user.role !== "ceo" && !COUNCIL.includes(user.role)) {
    return { ok: false, why: "Only the Launch Council (Ops Excellence, Marcom, Quality) or the CEO records a pick." };
  }
  // Integrity rule 1: whoever submitted an idea never picks it.
  if (idea.submittedBy === user.id) return { ok: false, why: "You submitted this idea, so someone else on the council picks it." };
  if (!idea.scoutCard) return { ok: false, why: "Scout hasn't written a card for this idea yet." };
  if (idea.scoutCard.provisionalTier === 3 && user.role !== "ceo") {
    return { ok: false, why: "Scout rates this a Tier 3 bet, so the CEO joins the pick and records it." };
  }
  return { ok: true };
}

/** Closing the month's council carries unpicked ideas over to next month. */
export function canCloseCouncil(user: User): { ok: boolean; why?: string } {
  if (user.role !== "ceo" && !COUNCIL.includes(user.role)) return { ok: false, why: "Only the Launch Council or the CEO closes the month's council." };
  return { ok: true };
}

/** A rough spec from what the submitter told us, so Scout can apply the real tier rules. */
export function sketchSpec(idea: Idea, band: CategoryLimits): Spec {
  const price = idea.priceEgp && idea.priceEgp > 0 ? idea.priceEgp : Math.round((band.priceBandMinEgp + band.priceBandMaxEgp) / 2);
  return {
    description: idea.title,
    ingredients: idea.needs?.newIngredient
      ? [{ name: "New ingredient (to confirm)", isNew: true, supplier: "To confirm", supplierIsNew: true, qty: 0, unit: "", unitCostEgp: 0 }]
      : [],
    equipment: idea.needs?.newEquipment ? [{ name: "New equipment (to confirm)", isNew: true }] : [],
    newCategory: !!idea.needs?.newCategory,
    newPartner: false,
    capexEgp: 0,
    proposedPriceEgp: price,
    standards: [],
    shelfLifeHours: 0,
    forecastUnitsPerStorePerDay: 0,
  };
}

/** Scout's provisional tier. The Tiering agent sets the real one once the record exists. */
export function provisionalTier(idea: Idea, band: CategoryLimits): { tier: Tier; reasons: string[] } {
  const t = computeTier(sketchSpec(idea, band), band);
  // The sketch's placeholder items become plain reasons; the other reasons (price, category) read as they are.
  const reasons = t.reasons.filter((r) => !/to confirm|To confirm/.test(r));
  if (idea.needs?.newEquipment && t.tier === 3) reasons.unshift("Needs new equipment (per the submitter)");
  if (idea.needs?.newIngredient && t.tier === 2) reasons.unshift("Needs a new ingredient or supplier (per the submitter)");
  if (!idea.priceEgp) reasons.push("No price given yet; assumed the middle of the price band");
  return { tier: t.tier, reasons };
}

// ---------- pick inputs ----------

export interface PickInput {
  ownerId: string;
  reason: string;
  /** Working name for the product. Defaults to the idea's title. */
  name?: string;
  /** Needed when the idea has none (some portfolio prompts). */
  category?: Category;
  /** Working menu price, EGP. Needed when the idea has none; Finance and the owner refine it in Design. */
  priceEgp?: number;
}

export function validatePick(idea: Idea, input: PickInput, owner: User | undefined): string | undefined {
  if (!owner || owner.role !== "launch_owner") return "The owner must be a Launch Owner.";
  if (input.reason.trim().length < PICK_REASON_MIN) return `Write the council's reason (at least ${PICK_REASON_MIN} characters).`;
  if (!idea.category && !input.category) return "Choose a category for this idea.";
  const price = input.priceEgp ?? idea.priceEgp;
  if (!price || price <= 0) return "Set a working price (EGP).";
  return undefined;
}

// ---------- portfolio prompts ----------

export interface PortfolioPrompt {
  key: string;
  title: string;
  evidence: string;
  category?: Category;
}

/**
 * Gaps the portfolio raises into the inbox: no Tier 3 bet this quarter, a free menu slot,
 * and a product on the menu that a review found weak. Each prompt is raised once (by key).
 */
export function portfolioPrompts(launches: Launch[], ideas: Idea[], slotsTotal: number, today: string): PortfolioPrompt[] {
  const q = quarterOf(today);
  const out: PortfolioPrompt[] = [];
  const pickedThisQuarter = ideas.filter((i) => i.pick && quarterOf(i.pick.at) === q);
  const tier3ThisQuarter = pickedThisQuarter.some((i) => launches.find((l) => l.id === i.launchId)?.tier === 3);
  if (!tier3ThisQuarter) {
    out.push({
      key: `no-tier3:${q}`,
      title: "No bigger bet (Tier 3) picked this quarter",
      evidence: `No Tier 3 launch has been picked in ${q}. A new category, new equipment or a new partner keeps the menu moving.`,
    });
  }
  const used = launches.filter((l) => ON_MENU.includes(l.stage)).length;
  if (used < slotsTotal) {
    out.push({
      key: `slot:${q}:${used}`,
      title: `A menu slot is free (${used} of ${slotsTotal} used)`,
      evidence: `Only ${used} of the quarter's ${slotsTotal} new-item slots are on the menu.`,
    });
  }
  for (const l of launches) {
    const last = l.reviews?.[l.reviews.length - 1];
    if (!last || (last.decision !== "fix" && last.decision !== "kill")) continue;
    out.push({
      key: `weak:${l.id}:${last.checkpoint}`,
      title: last.decision === "kill" ? `Replace ${l.name} (taken off the menu)` : `${l.name} is weak: a fix or a replacement`,
      evidence: `The Day ${last.checkpoint} review decided ${last.decision.toUpperCase()} for ${l.name}.`,
      category: l.category,
    });
  }
  const raised = new Set(ideas.map((i) => i.promptKey).filter(Boolean));
  return out.filter((p) => !raised.has(p.key));
}
