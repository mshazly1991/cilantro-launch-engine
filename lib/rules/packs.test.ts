import { describe, expect, it } from "vitest";
import type { Launch, PackTeam, Role, TeamPack, User } from "@/lib/types";
import { canDecidePack, canGeneratePacks, canRedraftPack, packState, packsWaiting, teamsToDraft } from "@/lib/rules/packs";
import { emptyGates, gateChecks } from "@/lib/rules/gates";

const as = (role: Role, id = `u-${role}`): User => ({ id, name: role, role });
const owner = as("launch_owner", "u-owner");

const pack = (team: PackTeam, over: Partial<TeamPack> = {}): TeamPack => ({
  team,
  content: "x",
  source: "template",
  preparedBy: "agent:brief",
  status: "draft",
  draftNumber: 1,
  recordVersion: 3,
  generatedAt: "",
  ...over,
});

function launch(over: Partial<Launch> = {}): Launch {
  return {
    id: "L-X",
    ideaId: "I-X",
    name: "X",
    category: "bakery",
    ownerId: owner.id,
    stage: "prepare",
    lockedAt: "x",
    version: 3,
    tier: 1,
    tierReasons: [],
    createdAt: "",
    updatedAt: "",
    gates: emptyGates(),
    spec: {
      description: "",
      ingredients: [],
      equipment: [],
      newCategory: false,
      newPartner: false,
      capexEgp: 0,
      proposedPriceEgp: 50,
      standards: [],
      shelfLifeHours: 0,
      forecastUnitsPerStorePerDay: 0,
    },
    ...over,
  };
}

const allApproved = () =>
  Object.fromEntries((["marcom", "training", "it_erp", "quality", "supply"] as PackTeam[]).map((t) => [t, pack(t, { status: "approved" })]));

describe("team packs", () => {
  it("only a Launch Owner asks for packs, and only after Spec lock", () => {
    expect(canGeneratePacks(owner, launch()).ok).toBe(true);
    expect(canGeneratePacks(as("marcom"), launch()).ok).toBe(false);
    expect(canGeneratePacks(owner, launch({ stage: "design", lockedAt: undefined })).ok).toBe(false);
  });

  it("only the team decides its pack; never the owner (maker ≠ checker)", () => {
    const l = launch({ packs: { marcom: pack("marcom") } });
    expect(canDecidePack(as("marcom"), l, "marcom").ok).toBe(true);
    expect(canDecidePack(as("quality"), l, "marcom").ok).toBe(false);
    expect(canDecidePack(as("ceo"), l, "marcom").ok).toBe(false);
    expect(canDecidePack({ ...as("marcom"), id: owner.id }, l, "marcom").ok).toBe(false);
  });

  it("a record change makes approved packs out of date and blocks Gate 2", () => {
    const l = launch({ packs: allApproved() });
    expect(packsWaiting(l)).toEqual([]);
    const changed = { ...l, version: 4 };
    expect(packState(changed, "supply")).toBe("out_of_date");
    expect(teamsToDraft(changed)).toHaveLength(5);
    expect(canDecidePack(as("supply"), changed, "supply").ok).toBe(false);
    expect(canRedraftPack(owner, changed, "supply").ok).toBe(true);
  });

  it("Gate 2 check needs all five packs approved", () => {
    const ctx = { others: [], stores: [], maxLivePilotsPerArea: 2, today: "2026-12-02", menuSlots: 3 };
    const check = (l: Launch) => gateChecks("G2", l, ctx).find((c) => c.label === "Team packs approved")!;
    expect(check(launch()).ok).toBe(false);
    expect(check(launch({ packs: { ...allApproved(), it_erp: pack("it_erp") } })).detail).toMatch(/Waiting for IT and ERP/);
    expect(check(launch({ packs: allApproved() })).ok).toBe(true);
  });

  it("an approved pack can't be redrafted", () => {
    const l = launch({ packs: allApproved() });
    expect(canRedraftPack(owner, l, "marcom").ok).toBe(false);
  });
});
