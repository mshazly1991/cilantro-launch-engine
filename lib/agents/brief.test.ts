import { beforeAll, describe, expect, it } from "vitest";
import type { Launch, Store } from "@/lib/types";
import { draftPack, firstPilotOrder, pilotUnits, templatePack, type BriefFacts } from "@/lib/agents/brief";
import { PACK_TEAMS } from "@/lib/rules/packs";

const stores: Store[] = [
  { id: "S05", name: "Zamalek", area: 2 },
  { id: "S06", name: "Maadi", area: 3 },
  { id: "S07", name: "Heliopolis", area: 3 },
];

const launch = {
  id: "L-X",
  ideaId: "I-X",
  name: "Test Pretzel",
  category: "bakery",
  ownerId: "u-owner",
  stage: "prepare",
  lockedAt: "2026-12-01",
  version: 7,
  tier: 2,
  tierReasons: [],
  createdAt: "",
  updatedAt: "",
  spec: {
    description: "Soft pretzel with sea salt",
    ingredients: [
      { name: "Dough", isNew: false, supplier: "Bakery Co", supplierIsNew: false, qty: 0.1, unit: "kg", unitCostEgp: 40 },
      { name: "Sea salt", isNew: true, supplier: "Salt Ltd", supplierIsNew: true, qty: 0.002, unit: "kg", unitCostEgp: 100 },
    ],
    equipment: [{ name: "Oven", isNew: false }],
    newCategory: false,
    newPartner: false,
    capexEgp: 0,
    proposedPriceEgp: 65,
    standards: [{ attribute: "Weight", target: 120, tolerance: 5, unit: "g" }],
    shelfLifeHours: 8,
    forecastUnitsPerStorePerDay: 20,
  },
  pilotDesign: {
    testStoreIds: ["S05", "S06"],
    controlStoreIds: ["S07"],
    startDate: "",
    durationDays: 14,
    thresholds: [{ metric: "complaints_per_1000", operator: "<=", value: 3 }],
    stopRule: "Stop if complaints exceed 5 per 1000",
  },
} as Launch;

const facts: BriefFacts = { launch, stores, ownerName: "Owner" };

beforeAll(() => {
  delete process.env.ANTHROPIC_API_KEY;
});

describe("Brief agent templates", () => {
  it("sizes the first pilot order from forecast × test stores × days, plus 10%", () => {
    expect(pilotUnits(launch)).toBe(20 * 2 * 14);
    const dough = firstPilotOrder(launch)[0];
    expect(dough.qty).toBe(Math.round(0.1 * 560 * 1.1 * 100) / 100); // 61.6 kg
    expect(dough.costEgp).toBe(2464);
  });

  it("writes a pack for every team from the record's own facts", () => {
    for (const t of PACK_TEAMS) expect(templatePack(t, facts).length).toBeGreaterThan(50);
    expect(templatePack("quality", facts)).toContain("Weight is 120 g ± 5");
    expect(templatePack("quality", facts)).toContain("New supplier: Salt Ltd");
    expect(templatePack("it_erp", facts)).toContain("Do not turn on in the control stores: Heliopolis");
    expect(templatePack("marcom", facts)).toContain("65 EGP");
    expect(templatePack("training", facts)).toContain("1. Add 0.1 kg Dough.");
  });

  it("returns a labelled template draft when AI isn't connected", async () => {
    const d = await draftPack("supply", facts);
    expect(d.source).toBe("template");
    expect(d.fallbackReason).toBe("AI not connected");
    expect(d.content).toContain("Estimated total");
  });
});
