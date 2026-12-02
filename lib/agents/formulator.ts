/**
 * Formulator agent (Design, Level 1: draft only). From the picked idea and the ingredients and equipment we
 * already use, it drafts a recipe (BOM), the cost per unit and three price options with the margin of each.
 * The Launch Owner edits and applies it and chooses the price; the agent never sets the final price.
 * Rule-based on sample data. The tiering, Finance and capacity agents check the record as usual once applied.
 */
import type { Category, CategoryLimits, Equipment, FormulatorDraft, Ingredient, Launch } from "@/lib/types";
import { bomCostEgp, marginPct, VAT_RATE } from "@/lib/rules/cost";
import { between } from "@/lib/rules/pilot";

export const FORMULATOR_SOURCE = "Ingredient list and recipe costs – sample data";

const ing = (name: string, qty: number, unit: string, unitCostEgp: number): Ingredient => ({
  name,
  qty,
  unit,
  unitCostEgp,
  isNew: false,
  supplier: "Existing",
  supplierIsNew: false,
});

/** The base every item in a category starts from (sample data). */
const BASE: Record<Category, { ingredients: Ingredient[]; equipment: Equipment[]; prepSeconds: number }> = {
  hot_beverage: {
    ingredients: [ing("Espresso", 18, "g", 0.45), ing("Milk", 250, "ml", 0.04)],
    equipment: [{ name: "Espresso machine", isNew: false }, { name: "Steam wand", isNew: false }],
    prepSeconds: 45,
  },
  cold_beverage: {
    ingredients: [ing("Espresso", 18, "g", 0.45), ing("Milk", 200, "ml", 0.04), ing("Ice", 150, "g", 0.02)],
    equipment: [{ name: "Espresso machine", isNew: false }, { name: "Blender", isNew: false }],
    prepSeconds: 50,
  },
  food: {
    ingredients: [ing("Bread or wrap", 1, "pc", 9)],
    equipment: [{ name: "Panini press", isNew: false }],
    prepSeconds: 70,
  },
  bakery: {
    ingredients: [ing("Dough (existing)", 1, "pc", 14)],
    equipment: [{ name: "Oven", isNew: false }],
    prepSeconds: 20,
  },
  dessert: {
    ingredients: [ing("Dessert base", 1, "portion", 18)],
    equipment: [{ name: "Display fridge", isNew: false }],
    prepSeconds: 20,
  },
};

/** Portion of a new flavour ingredient, by category (sample data). */
const PORTION_G: Record<Category, number> = { hot_beverage: 20, cold_beverage: 25, food: 80, bakery: 25, dessert: 40 };

/** Words that name the kind of product, not a flavour (so they don't become ingredients). */
const GENERIC = new Set([
  "a", "an", "the", "and", "with", "for", "of", "in", "on", "our", "new", "to", "tap",
  "latte", "coffee", "mocha", "drink", "iced", "hot", "cold", "fresh", "baked", "breakfast", "lunch", "winter", "summer",
  "wrap", "sandwich", "cookie", "cookies", "muffin", "cake", "range", "bowl", "toast", "premium", "test", "case", "ramadan",
]);

const flavourWords = (name: string) =>
  name
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length > 2 && !GENERIC.has(w))
    .slice(0, 2);

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Round a menu price up to the nearest 5 EGP. */
const roundPrice = (p: number) => Math.ceil(p / 5) * 5;

/** The price (with VAT) that gives a target margin on a cost. */
export function priceForMargin(costEgp: number, marginPctTarget: number): number {
  return costEgp / (1 - marginPctTarget / 100) * (1 + VAT_RATE);
}

export function draftFormulation(launch: Launch, others: Launch[], band: CategoryLimits): Omit<FormulatorDraft, "generatedAt"> {
  const base = BASE[launch.category];
  const library = others.flatMap((l) => l.spec.ingredients).filter((i) => !i.isNew && !/to confirm|to source/i.test(i.name));
  const notes: string[] = [];
  const ingredients = base.ingredients.map((i) => ({ ...i }));
  for (const word of flavourWords(launch.name)) {
    const match = library.find((i) => i.name.toLowerCase().includes(word));
    if (match) {
      ingredients.push({ ...match });
      notes.push(`${match.name} is already on our ingredient list (${match.supplier}).`);
    } else {
      const cost = Math.round(between(`${launch.id}:${word}`, 0.25, 0.9) * 100) / 100;
      ingredients.push({ name: `${cap(word)} (to source)`, qty: PORTION_G[launch.category], unit: "g", unitCostEgp: cost, isNew: true, supplier: "To source", supplierIsNew: true });
      notes.push(`${cap(word)} is new: Supply Chain sources it. Its cost (${cost} EGP per g) is an estimate.`);
    }
  }
  // Keep equipment the owner already listed (new equipment stays new: the tier follows the record).
  const equipment = [...base.equipment];
  for (const e of launch.spec.equipment) {
    if (!/to confirm/i.test(e.name) && !equipment.some((x) => x.name === e.name)) equipment.push(e);
    if (/to confirm/i.test(e.name)) notes.push("The idea said it needs new equipment: add the exact machine before Spec lock.");
  }
  const costEgp = bomCostEgp({ ...launch.spec, ingredients });
  const targets: [string, number][] = [
    ["Value", band.minMarginPct + 3],
    ["Standard", band.minMarginPct + 8],
    ["Premium", band.minMarginPct + 13],
  ];
  // Below the band, the options step up from its floor so the owner still has three real choices.
  const step = roundPrice((band.priceBandMaxEgp - band.priceBandMinEgp) * 0.1);
  const priceOptions = targets.map(([label, m], i) => {
    const raw = roundPrice(priceForMargin(costEgp, m));
    const priceEgp = Math.min(Math.max(raw, band.priceBandMinEgp + i * step), band.priceBandMaxEgp);
    return {
      label,
      priceEgp,
      marginPct: Math.round(marginPct({ ...launch.spec, ingredients, proposedPriceEgp: priceEgp }) * 10) / 10,
      inBand: raw >= band.priceBandMinEgp && raw <= band.priceBandMaxEgp,
    };
  });
  if (priceOptions.some((p) => !p.inBand)) notes.push("The price band sets some options, so their margin isn't the target margin.");
  notes.push("The Launch Owner chooses the price. Finance checks margin and band once it is applied.");
  return {
    ingredients,
    equipment,
    prepSeconds: base.prepSeconds,
    costEgp,
    priceOptions,
    notes,
    source: FORMULATOR_SOURCE,
    preparedBy: "agent:formulator",
    recordVersion: launch.version,
  };
}
