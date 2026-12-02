import { describe, expect, it } from "vitest";
import type { Idea, Launch, User } from "@/lib/types";
import { canPickIdea, portfolioPrompts, provisionalTier, validatePick } from "@/lib/rules/ideas";
import { buildCard, rankCards } from "@/lib/agents/scout";
import { detectIntent } from "@/lib/agents/assistant";

const band = { minMarginPct: 65, priceBandMinEgp: 60, priceBandMaxEgp: 220 };
const bands = { hot_beverage: band, cold_beverage: band, food: band, bakery: band, dessert: band };
const u = (id: string, role: User["role"]): User => ({ id, name: id, role });

function idea(over: Partial<Idea> = {}): Idea {
  return {
    id: "I-1",
    title: "Pistachio Latte",
    category: "hot_beverage",
    kind: "submitted",
    source: "customer_feedback",
    evidence: "Forty Talabat reviews asked for pistachio in October",
    priceEgp: 130,
    submittedBy: "u-marcom",
    submittedAt: "2026-12-01T09:00:00Z",
    status: "open",
    ...over,
  };
}

const ctx = { launches: [] as Launch[], bands, freeMenuSlots: 1, today: "2026-12-02" };
const withCard = (i: Idea): Idea => {
  const r = rankCards([{ id: i.id, card: buildCard(i, ctx) }])[0];
  return { ...i, scoutCard: { ...r.card, rank: r.rank, rankReasons: r.rankReasons, generatedAt: "" } };
};

describe("Scout's provisional tier uses the real tier rules", () => {
  it("existing ingredients and a price in band: Tier 1; new ingredient: Tier 2; new equipment or a price outside the band: Tier 3", () => {
    expect(provisionalTier(idea(), band).tier).toBe(1);
    expect(provisionalTier(idea({ needs: { newIngredient: true } }), band).tier).toBe(2);
    expect(provisionalTier(idea({ needs: { newEquipment: true } }), band).tier).toBe(3);
    expect(provisionalTier(idea({ priceEgp: 300 }), band).tier).toBe(3);
    expect(provisionalTier(idea({ priceEgp: undefined }), band).reasons.join()).toMatch(/No price given/);
  });
});

describe("Scout card", () => {
  it("every number carries its source and there is always a case against", () => {
    const c = buildCard(idea(), ctx);
    expect(c.salesRange.source).toMatch(/sample data/);
    expect(c.marginRangePct.source).toBeTruthy();
    expect(c.evidence.every((e) => e.source)).toBe(true);
    expect(c.caseAgainst.length).toBeGreaterThan(0);
    expect(c.preparedBy).toBe("agent:scout");
  });

  it("flags cannibalisation when a similar item already exists, and ranks it lower", () => {
    const latte = { id: "L-1", name: "Cardamom Latte", category: "hot_beverage", stage: "rollout", spec: { proposedPriceEgp: 0, ingredients: [] } } as unknown as Launch;
    const crowded = buildCard(idea(), { ...ctx, launches: [latte] });
    expect(crowded.cannibalisationRisk.level).toBe("high");
    const ranked = rankCards([
      { id: "A", card: crowded },
      { id: "B", card: buildCard(idea({ title: "Halloumi wrap", category: "food" }), ctx) },
    ]);
    expect(ranked[0].id).toBe("B");
    expect(ranked[1].rankReasons.join()).toMatch(/Below B/);
  });
});

describe("council pick rules", () => {
  it("council seats or the CEO; never the submitter; Tier 3 needs the CEO; a Scout card first", () => {
    const i = withCard(idea());
    expect(canPickIdea(u("u-opex", "ops_excellence"), i).ok).toBe(true);
    expect(canPickIdea(u("u-ceo", "ceo"), i).ok).toBe(true);
    expect(canPickIdea(u("u-shorouk", "launch_owner"), i).ok).toBe(false);
    expect(canPickIdea(u("u-finance", "finance"), i).ok).toBe(false);
    expect(canPickIdea(u("u-marcom", "marcom"), i).why).toMatch(/submitted/);
    expect(canPickIdea(u("u-opex", "ops_excellence"), idea()).why).toMatch(/Scout/);
    const bet = withCard(idea({ needs: { newEquipment: true } }));
    expect(canPickIdea(u("u-opex", "ops_excellence"), bet).why).toMatch(/CEO/);
    expect(canPickIdea(u("u-ceo", "ceo"), bet).ok).toBe(true);
    expect(canPickIdea(u("u-ceo", "ceo"), { ...i, status: "picked" }).ok).toBe(false);
  });

  it("needs a Launch Owner, a written reason, a category and a working price", () => {
    const owner = u("u-shorouk", "launch_owner");
    expect(validatePick(idea(), { ownerId: owner.id, reason: "Strong demand" }, owner)).toBeUndefined();
    expect(validatePick(idea(), { ownerId: "x", reason: "Strong demand" }, u("x", "quality"))).toMatch(/Launch Owner/);
    expect(validatePick(idea(), { ownerId: owner.id, reason: "ok" }, owner)).toMatch(/reason/);
    expect(validatePick(idea({ category: undefined }), { ownerId: owner.id, reason: "Strong demand" }, owner)).toMatch(/category/);
    expect(validatePick(idea({ priceEgp: undefined }), { ownerId: owner.id, reason: "Strong demand" }, owner)).toMatch(/price/);
  });
});

describe("assistant intent", () => {
  it("routes the two rule-based questions and leaves the rest to AI", () => {
    expect(detectIntent("What's waiting for me today?")).toBe("waiting");
    expect(detectIntent("what do I need to do")).toBe("waiting");
    expect(detectIntent("Why is L-002 blocked?")).toBe("blocked");
    expect(detectIntent("Why can't Kretze go live?")).toBe("blocked");
    expect(detectIntent("What does this gate still need?")).toBe("blocked");
    expect(detectIntent("Which pilots are running in area 1?")).toBe("other");
  });
});

describe("portfolio prompts", () => {
  it("raises no-Tier-3, free-slot and weak-product prompts once each", () => {
    const weak = { id: "L-9", name: "Old Mocha", category: "hot_beverage", stage: "sustain", reviews: [{ checkpoint: 30, decision: "fix" }] } as unknown as Launch;
    const p = portfolioPrompts([weak], [], 3, "2026-12-02");
    expect(p.map((x) => x.key)).toEqual(["no-tier3:2026-Q4", "slot:2026-Q4:1", "weak:L-9:30"]);
    expect(p[2].category).toBe("hot_beverage");
    const raised = p.map((x) => idea({ id: x.key, kind: "portfolio_prompt", promptKey: x.key }));
    expect(portfolioPrompts([weak], raised, 3, "2026-12-02")).toHaveLength(0);
  });
});
