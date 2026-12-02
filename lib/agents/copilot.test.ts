import { describe, expect, it } from "vitest";
import type { Launch, Role, User } from "@/lib/types";
import { answerFromPack, findInPack, NOT_COVERED, parsePack } from "@/lib/agents/copilot";
import { canAskCopilot } from "@/lib/rules/copilot";

const PACK = [
  "## Build Steps",
  "1. Add 18 g Espresso beans.",
  "2. Add 200 ml Steamed milk.",
  "3. Add 15 ml Spice syrup.",
  "4. Check against the standards below before serving.",
  "",
  "## Standards to Hit",
  "- **Drink temperature**: 65 °C ± 3",
  "- Shelf life: 4 hours. Discard after that.",
  "",
  "## Selling Line",
  '- "Have you tried our new Spice Latte?"',
].join("\n");

const as = (role: Role): User => ({ id: `u-${role}`, name: role, role });

describe("Station copilot (milestone 8, Level 1)", () => {
  it("reads the pack into quotable lines", () => {
    const lines = parsePack(PACK);
    expect(lines[0]).toEqual({ section: "Build Steps", text: "Add 18 g Espresso beans." });
    expect(lines.find((l) => l.section === "Standards to Hit")!.text).toBe("Drink temperature: 65 °C ± 3");
  });

  it("quotes the pack: build steps in order, the temperature, the shelf life", () => {
    const make = findInPack("How do I make it?", PACK);
    expect(make.kind).toBe("quoted");
    expect(make.quotes.map((q) => q.text)).toEqual(expect.arrayContaining(["Add 18 g Espresso beans.", "Add 200 ml Steamed milk.", "Add 15 ml Spice syrup."]));
    expect(findInPack("What temperature should it be?", PACK).quotes[0].text).toMatch(/65 °C/);
    expect(findInPack("When do I throw it away?", PACK).quotes.some((q) => /4 hours/.test(q.text))).toBe(true);
  });

  it("says the pack doesn't cover it, and never answers a food-safety question the pack doesn't state", () => {
    expect(findInPack("What's the wifi password?", PACK)).toMatchObject({ kind: "not_covered", text: NOT_COVERED });
    const nuts = findInPack("Does the spice syrup have nuts?", PACK);
    expect(nuts.kind).toBe("not_covered");
    expect(nuts.text).toMatch(/food-safety/);
    expect(nuts.quotes).toEqual([]);
  });

  it("without an API key it answers by rules only", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const a = await answerFromPack("What temperature?", PACK, "Spice Latte");
    expect(a.source).toBe("rules");
  });

  it("only for products in stores with an approved Training pack; never the Admin", () => {
    const launch = (over: Partial<Launch>) => ({ stage: "rollout", version: 2, packs: { training: { status: "approved", recordVersion: 2 } }, ...over }) as unknown as Launch;
    expect(canAskCopilot(as("training"), launch({})).ok).toBe(true);
    expect(canAskCopilot(as("launch_owner"), launch({})).ok).toBe(true);
    expect(canAskCopilot(as("admin"), launch({})).ok).toBe(false);
    expect(canAskCopilot(as("training"), launch({ stage: "prepare" })).ok).toBe(false);
    expect(canAskCopilot(as("training"), launch({ version: 3 })).why).toMatch(/Training pack/);
  });
});
