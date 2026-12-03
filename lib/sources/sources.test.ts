import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import type { CategoryLimits, Category, Idea, Launch } from "@/lib/types";
import type { PersonaFile, Sources, ZakiSnapshot } from "@/lib/sources/types";
import { categoryProducts, categoryTrend, matchPersona, recentLaunches } from "@/lib/sources";
import { buildCard, CANNIBALISATION_SHARE } from "@/lib/agents/scout";
import { draftForecast } from "@/lib/agents/forecaster";
import { readAnswer, toFindings } from "@/lib/agents/research";
import { costUsd } from "@/lib/rules/aiCost";
import { AGENT_LABEL, AGENT_LEVELS } from "@/lib/rules/spotcheck";

const TODAY = "2026-12-03";
const months = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"].map((month) => ({ month, netSalesEgp: 1_000_000, units: 10_000 }));
const product = (over: Partial<ZakiSnapshot["products"][number]>): ZakiSnapshot["products"][number] => ({
  name: "Regular Spiced Mocha",
  category: "hot_beverage",
  unitsPerStorePerDay: 1,
  storesSelling: 60,
  avgPriceEgp: 120,
  netSales90dEgp: 100_000,
  firstSoldDate: "2021-01-01",
  metric: "test",
  ...over,
});

const zaki: ZakiSnapshot = {
  source: "Zaki POS warehouse query (not a certified metric)",
  pulledAt: "2026-12-03T10:00:00Z",
  period: { start: "2026-09-04", end: "2026-12-02" },
  storeCount: 83,
  exclusions: "Aswan, Assiut, HQ",
  categories: [{ category: "hot_beverage", zakiCategoryNames: ["Hot Coffee Drinks"], months, trend3mPct: 10, metric: "test" }],
  products: [
    // A launch 30 days before the window ends, in two sizes: combined and re-rated over 30 days.
    product({ name: "Regular Oat Mocha", unitsPerStorePerDay: 0.4, firstSoldDate: "2026-11-03" }),
    product({ name: "Large Oat Mocha", unitsPerStorePerDay: 0.2, firstSoldDate: "2026-11-05" }),
    // A launch in March: on sale the whole window.
    product({ name: "Hot Pistachio Latte", unitsPerStorePerDay: 2, firstSoldDate: "2026-03-01", avgPriceEgp: 110 }),
    // A store test: too few stores to count.
    product({ name: "Test Brew", unitsPerStorePerDay: 5, storesSelling: 3, firstSoldDate: "2026-10-01" }),
    // Established items.
    product({ name: "Regular Cappuccino", unitsPerStorePerDay: 5 }),
    product({ name: "Regular Latte", unitsPerStorePerDay: 4 }),
  ],
  complaints: [
    { category: "hot_beverage", productName: null, count90d: 120, topThemes: ["Spillage", "Cold"] },
    // Already inside the category total above: must not be counted again.
    { category: "hot_beverage", productName: "Regular Cappuccino", count90d: 40, topThemes: ["Cold"] },
  ],
  notes: [],
};

const personas: PersonaFile = {
  source: "Test persona file",
  url: "https://example.com/personas",
  supporting: [],
  pulledAt: "2026-12-03T10:00:00Z",
  asOf: "2026-11-03",
  personas: [
    { id: "persona-a", name: "Test Persona A", sharePct: 18.6, summary: "", needs: [], occasions: [], favouriteCategories: ["hot_beverage"], priceSensitivity: null, channels: [], keywords: ["pistachio", "latte"] },
    { id: "persona-b", name: "Test Persona B", sharePct: 9.1, summary: "", needs: [], occasions: [], favouriteCategories: ["food"], priceSensitivity: null, channels: [], keywords: ["sandwich", "new", "iced"] },
  ],
  notes: [],
};

const sources: Sources = { sales: zaki, personas };
const band: CategoryLimits = { minMarginPct: 65, priceBandMinEgp: 60, priceBandMaxEgp: 220 };
const bands = { hot_beverage: band, cold_beverage: band, food: band, bakery: band, dessert: band } as Record<Category, CategoryLimits>;
const idea = (over: Partial<Idea> = {}): Idea => ({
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
});
const ctx = { launches: [] as Launch[], bands, freeMenuSlots: 1, today: TODAY, sources };

describe("Zaki adapter", () => {
  it("combines sizes, re-rates mid-window launches over their days on sale, and drops store tests", () => {
    const all = categoryProducts(sources, "hot_beverage");
    const oat = all.find((p) => p.name.includes("Oat Mocha"))!;
    expect(oat.variants).toBe(2);
    expect(oat.daysOnSale).toBe(30);
    expect(oat.unitsPerStorePerDay).toBeCloseTo(0.6 * (90 / 30), 1);
    expect(all.some((p) => p.name === "Test Brew")).toBe(false);
    expect(recentLaunches(sources, "hot_beverage", TODAY).map((p) => p.name).sort()).toEqual(["Hot Pistachio Latte", "Regular Oat Mocha"]);
  });

  it("uses Zaki's trend with its period and a dated label, else labelled sample data", () => {
    const t = categoryTrend(sources, "hot_beverage", TODAY);
    expect(t).toMatchObject({ pct: 10, period: "Sep–Nov 2026 vs Jun–Aug 2026" });
    expect(t.source).toMatch(/^Zaki POS warehouse query \(not a certified metric\).*pulled 3 Dec 2026/);
    expect(categoryTrend({}, "hot_beverage", TODAY).source).toBe("POS – sample data");
  });

  it("matches a persona only on a keyword, never on category alone, and never without the persona file", () => {
    expect(matchPersona(sources, "Pistachio Latte", "hot_beverage")?.persona.id).toBe("persona-a");
    expect(matchPersona(sources, "Spiced Mocha", "hot_beverage")).toBeUndefined();
    // "new" and "iced" say nothing about who it's for.
    expect(matchPersona(sources, "A new iced mocha", "cold_beverage")).toBeUndefined();
    expect(matchPersona({}, "Pistachio Latte", "hot_beverage")).toBeUndefined();
  });
});

describe("Scout on real data (milestone 13)", () => {
  it("ranks by net gross profit a month, with the method and every source shown", () => {
    const c = buildCard(idea(), ctx);
    expect(c.salesRange.source).toMatch(/Zaki.*median of 2 items first sold/);
    const gp = c.grossProfit!;
    expect(gp.lowEgp).toBeLessThan(gp.midEgp);
    expect(gp.midEgp).toBeLessThan(gp.highEgp);
    expect(gp.method).toMatch(/83 stores × 30 days × EGP 114 net of VAT/);
    expect(gp.source).toMatch(/trading branches/);
    expect(c.score).toBe(Math.round(gp.midEgp / 1000));
    expect(c.persona).toMatchObject({ name: "Test Persona A", source: "Test persona file (as of 2026-11-03)" });
    expect(c.evidence.some((e) => /^120 .*complaints in the last 90 days, mostly Spillage, Cold/.test(e.text))).toBe(true);
    expect(c.caseAgainst.join()).not.toMatch(/sample data/);
  });

  it("takes cannibalisation off the gross profit", () => {
    const latte = { id: "L-1", name: "Cardamom Latte", category: "hot_beverage", stage: "rollout", spec: { proposedPriceEgp: 0, ingredients: [] } } as unknown as Launch;
    const clear = buildCard(idea(), ctx).grossProfit!.midEgp;
    const crowded = buildCard(idea(), { ...ctx, launches: [latte] }).grossProfit!.midEgp;
    const ratio = (1 - CANNIBALISATION_SHARE.lookalike) / (1 - CANNIBALISATION_SHARE.low);
    expect(crowded / clear).toBeCloseTo(ratio, 2);
  });

  it("gives no gross profit without a category (ranks it last), and never an inverted range", () => {
    const none = buildCard(idea({ category: undefined, kind: "portfolio_prompt" }), ctx);
    expect(none.grossProfit).toBeUndefined();
    expect(none.score).toBe(0);
    expect(none.caseAgainst.join()).toMatch(/can't estimate the gross profit/);
    const thin = buildCard(idea({ category: "dessert" }), ctx);
    expect(thin.salesRange.low).toBeLessThanOrEqual(thin.salesRange.high);
  });

  it("says when no persona asks for it, and when the numbers are still sample data", () => {
    expect(buildCard(idea({ title: "Spiced Mocha", evidence: "Staff suggestion from two branches in Cairo" }), ctx).caseAgainst.join()).toMatch(/No persona/);
    expect(buildCard(idea(), { ...ctx, sources: {} }).caseAgainst.join()).toMatch(/sample data until Zaki is connected/);
  });
});

describe("Forecaster totals and materials (milestone 13)", () => {
  const launch = {
    id: "L-9",
    name: "Pistachio Latte",
    category: "hot_beverage",
    stage: "design",
    version: 3,
    spec: {
      proposedPriceEgp: 114,
      forecastUnitsPerStorePerDay: 0,
      ingredients: [
        { name: "Pistachio paste", isNew: true, supplier: "Nuts Co", supplierIsNew: false, qty: 0.02, unit: "kg", unitCostEgp: 900 },
        { name: "Milk", isNew: false, supplier: "Dairy", supplierIsNew: false, qty: 0.25, unit: "L", unitCostEgp: 40 },
      ],
    },
    pilotDesign: { testStoreIds: ["S1", "S2", "S3"], controlStoreIds: [], startDate: "2026-12-06", durationDays: 21, thresholds: [], stopRule: "" },
  } as unknown as Launch;

  it("uses Zaki launches as comparables and turns the estimate into total sales and materials", () => {
    const untested = { ...launch, id: "L-8", name: "Other latte", stage: "design", spec: { ...launch.spec, forecastUnitsPerStorePerDay: 30 } } as Launch;
    const f = draftForecast(launch, [untested], 65, TODAY, { sources });
    // Real launches only: the other launch's untested forecast is left out.
    expect(f.comparables.every((c) => c.launchId === undefined && /^Zaki: first sold/.test(c.basis))).toBe(true);
    expect(f.source).toMatch(/Zaki/);
    const t = f.totals!;
    expect(t).toMatchObject({ pilotStores: 3, pilotDays: 21, rolloutStores: 83 });
    expect(t.pilotUnits).toBe(Math.round(f.unitsPerStorePerDay * 3 * 21));
    expect(t.monthlyNetSalesEgp).toBe(Math.round(t.monthlyUnits * 100));
    const paste = f.materials!.find((m) => m.ingredient === "Pistachio paste")!;
    expect(paste).toMatchObject({ isNew: true, unit: "kg" });
    expect(paste.monthlyQty).toBeCloseTo(0.02 * t.monthlyUnits, 0);
  });

  it("without a pilot design it says it used a default pilot", () => {
    const f = draftForecast({ ...launch, pilotDesign: undefined }, [], 65, TODAY);
    expect(f.totals!.source).toMatch(/Default pilot/);
    expect(f.source).toMatch(/sample data/);
  });
});

describe("Web research findings (milestone 13)", () => {
  it("reads citations and page ages, and keeps only cited claims with a link and date", () => {
    const content = [
      { type: "web_search_tool_result", tool_use_id: "t", caller: { type: "direct" }, content: [{ type: "web_search_result", url: "https://a.example/x", title: "A", encrypted_content: "", page_age: "2026-11-20" }] },
      { type: "text", text: "Uncited opinion. ", citations: null },
      { type: "text", text: "Pistachio sales rose in Cairo cafés.", citations: [{ type: "web_search_result_location", url: "https://a.example/x", title: "A", cited_text: "rose", encrypted_index: "" }] },
    ] as unknown as Anthropic.ContentBlock[];
    const read = readAnswer(content);
    expect(read.citations).toHaveLength(1);
    const { findings, summary } = toFindings({ ok: true, model: "m", citations: read.citations, text: read.text }, TODAY);
    expect(findings).toEqual([{ text: "Pistachio sales rose in Cairo cafés.", title: "A", url: "https://a.example/x", date: "page dated 2026-11-20" }]);
    expect(summary).toBeTruthy();
    expect(toFindings({ ok: true, model: "m", citations: [], text: "No sources at all" }, TODAY)).toEqual({ findings: [], summary: "" });
  });

  it("prices web searches at USD 0.01 each on top of tokens", () => {
    expect(costUsd("claude-opus-5-5", { inputTokens: 0, outputTokens: 0, webSearches: 5 })).toBeCloseTo(0.05, 6);
  });
});

describe("spot-check covers every agent", () => {
  it("has a label and a starting level for each agent that writes to the log", () => {
    for (const a of ["scout", "formulator", "forecaster", "studio", "guardian", "setup", "copilot", "assistant", "brief", "readout", "tiering", "finance", "capacity", "portfolio"]) {
      expect(AGENT_LABEL[a]).toBeTruthy();
      expect(AGENT_LEVELS[a]).toBeGreaterThanOrEqual(1);
    }
  });
});
