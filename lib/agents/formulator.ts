/**
 * Formulator agent (Design, Level 1: draft only). From the picked idea, the persona it's for, and the ingredients
 * (SKUs) and equipment we already have, it drafts up to three candidate recipes, scores each for impact and ease,
 * checks the cost against Finance's limit, writes the preparation method, and recommends one with the case against.
 * The Launch Owner chooses the recipe and the price and applies it; the agent never sets the final price.
 * Rule-based: real SKUs and costs from Zaki when the snapshot is on this machine, else labelled sample data.
 */
import type { Category, CategoryLimits, Equipment, FormulatorDraft, Ingredient, Launch, PriceOption, RecipeOption } from "@/lib/types";
import type { Sources } from "@/lib/sources/types";
import { bomCostEgp, marginPct, VAT_RATE } from "@/lib/rules/cost";
import { between } from "@/lib/rules/pilot";
import { findSku, skuLabel, typicalQty } from "@/lib/sources";

export const FORMULATOR_SOURCE = "Ingredient list and recipe costs – sample data";
const EQUIPMENT_SOURCE = "Store equipment list – sample data";

const ing = (name: string, qty: number, unit: string, unitCostEgp: number): Ingredient => ({
  name,
  qty,
  unit,
  unitCostEgp,
  isNew: false,
  supplier: "Existing",
  supplierIsNew: false,
});

/** The base every item in a category starts from (sample data), with the words to find each in our SKUs. */
const BASE: Record<Category, { ingredients: { i: Ingredient; find: string; exclude?: string[] }[]; equipment: Equipment[]; prepSeconds: number }> = {
  hot_beverage: {
    ingredients: [
      { i: ing("Espresso", 18, "g", 0.45), find: "beans", exclude: ["pack", "caffeinated", "decaf"] },
      { i: ing("Milk", 250, "ml", 0.04), find: "milk", exclude: ["oat", "almond", "coconut", "soy", "condensed", "evaporated", "powder"] },
    ],
    equipment: [{ name: "Espresso machine", isNew: false }, { name: "Steam wand", isNew: false }],
    prepSeconds: 45,
  },
  cold_beverage: {
    ingredients: [
      { i: ing("Espresso", 18, "g", 0.45), find: "beans", exclude: ["pack", "caffeinated", "decaf"] },
      { i: ing("Milk", 200, "ml", 0.04), find: "milk", exclude: ["oat", "almond", "coconut", "soy", "condensed", "evaporated", "powder"] },
      { i: ing("Ice", 150, "g", 0.02), find: "ice", exclude: ["cream"] },
    ],
    equipment: [{ name: "Espresso machine", isNew: false }, { name: "Blender", isNew: false }],
    prepSeconds: 50,
  },
  food: {
    ingredients: [{ i: ing("Bread or wrap", 1, "pc", 9), find: "wrap" }],
    equipment: [{ name: "Panini press", isNew: false }],
    prepSeconds: 70,
  },
  bakery: {
    ingredients: [{ i: ing("Dough (existing)", 1, "pc", 14), find: "dough" }],
    equipment: [{ name: "Oven", isNew: false }],
    prepSeconds: 20,
  },
  dessert: {
    ingredients: [{ i: ing("Dessert base", 1, "portion", 18), find: "base" }],
    equipment: [{ name: "Display fridge", isNew: false }],
    prepSeconds: 20,
  },
};

/** Portion of a new flavour ingredient, by category (sample data). */
const PORTION_G: Record<Category, number> = { hot_beverage: 20, cold_beverage: 25, food: 80, bakery: 25, dessert: 40 };
/** Seconds a flavour or topping adds at the station (sample data). */
const SECONDS_PER_EXTRA = 8;

/** A finishing touch guests see, looked for in our SKUs by category. */
const TOPPING: Partial<Record<Category, string>> = { hot_beverage: "whipped", cold_beverage: "whipped", dessert: "whipped" };

/** Words that name the kind of product, not a flavour (so they don't become ingredients). */
const GENERIC = new Set([
  "a", "an", "the", "and", "with", "for", "of", "in", "on", "our", "new", "to", "tap",
  "latte", "coffee", "mocha", "drink", "iced", "hot", "cold", "fresh", "baked", "breakfast", "lunch", "winter", "summer",
  "wrap", "sandwich", "cookie", "cookies", "muffin", "cake", "range", "bowl", "toast", "premium", "test", "case", "ramadan",
]);

export const flavourWords = (name: string) =>
  name
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length > 2 && !GENERIC.has(w))
    .slice(0, 2);

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "Rose (to source)" → "Rose". */
const plain = (name: string) => name.replace(/ \((to source|to confirm)\)$/i, "");

/** Round a menu price up to the nearest 5 EGP. */
const roundPrice = (p: number) => Math.ceil(p / 5) * 5;

/** The price (with VAT) that gives a target margin on a cost. */
export function priceForMargin(costEgp: number, marginPctTarget: number): number {
  return costEgp / (1 - marginPctTarget / 100) * (1 + VAT_RATE);
}

/** Finance's limit: the most a unit may cost and still make the minimum margin at the top of the price band. */
export function costLimitEgp(band: CategoryLimits): number {
  return Math.round((band.priceBandMaxEgp / (1 + VAT_RATE)) * (1 - band.minMarginPct / 100) * 100) / 100;
}

function priceOptionsFor(launch: Launch, ingredients: Ingredient[], costEgp: number, band: CategoryLimits): PriceOption[] {
  const targets: [string, number][] = [
    ["Value", band.minMarginPct + 3],
    ["Standard", band.minMarginPct + 8],
    ["Premium", band.minMarginPct + 13],
  ];
  // Below the band, the options step up from its floor so the owner still has three real choices.
  const step = roundPrice((band.priceBandMaxEgp - band.priceBandMinEgp) * 0.1);
  return targets.map(([label, m], i) => {
    const raw = roundPrice(priceForMargin(costEgp, m));
    const priceEgp = Math.min(Math.max(raw, band.priceBandMinEgp + i * step), band.priceBandMaxEgp);
    return {
      label,
      priceEgp,
      marginPct: Math.round(marginPct({ ...launch.spec, ingredients, proposedPriceEgp: priceEgp }) * 10) / 10,
      inBand: raw >= band.priceBandMinEgp && raw <= band.priceBandMaxEgp,
    };
  });
}

const qtyText = (i: Ingredient) => `${i.qty} ${i.unit}`;

/** Step-by-step method from the recipe. A template: Quality sets the standards and any food-safety temperatures. */
export function prepMethodFor(category: Category, base: Ingredient[], flavours: Ingredient[], topping?: Ingredient): string[] {
  const add = flavours.map((f) => `Add ${qtyText(f)} ${plain(f.name)}.`);
  const finish = topping ? [`Finish with ${qtyText(topping)} ${topping.name}.`] : [];
  const [b0, b1, b2] = base;
  switch (category) {
    case "hot_beverage":
      return [
        `Pull ${qtyText(b0)} ${b0.name} into the cup.`,
        ...add.map((s) => s.replace(/\.$/, " and stir until it dissolves.")),
        `Steam ${qtyText(b1)} ${b1.name} and pour, holding back the foam until the end.`,
        ...finish,
        "Check the cup against the standard (weight, temperature) and serve within 2 minutes.",
      ];
    case "cold_beverage":
      return [
        ...add.map((s) => s.replace(/^Add/, "Pump or spoon").replace(/\.$/, " into the cup.")),
        `Fill with ${qtyText(b2)} ${b2.name}.`,
        `Pour ${qtyText(b1)} ${b1.name}.`,
        `Pull ${qtyText(b0)} ${b0.name} and pour it over the top.`,
        ...finish,
        "Lid, straw and serve within 2 minutes.",
      ];
    case "food":
      return [
        `Lay out the ${b0.name.toLowerCase()} (${qtyText(b0)}).`,
        ...add.map((s) => s.replace(/\.$/, ", spread evenly.")),
        "Toast in the panini press until golden and hot through (Quality sets the core temperature).",
        ...finish,
        "Cut, wrap and serve.",
      ];
    case "bakery":
      return [
        `Take ${qtyText(b0)} ${b0.name.toLowerCase()} from the fridge.`,
        ...add,
        "Bake on the oven programme for this item (Ops sets the time and temperature).",
        ...finish,
        "Cool, label with the time baked, and display.",
      ];
    case "dessert":
      return [
        `Portion ${qtyText(b0)} ${b0.name.toLowerCase()}.`,
        ...add,
        ...finish,
        "Keep in the display fridge (Quality sets the holding temperature) and serve.",
      ];
  }
}

export interface FormulatorOptions {
  /** SKU snapshot (and others); missing means the sample ingredient list. */
  sources?: Sources;
  /** The persona the idea is for, from Scout's card. */
  persona?: { name: string; why: string; source: string };
}

interface Build {
  label: string;
  summary: string;
  base: Ingredient[];
  flavours: Ingredient[];
  topping?: Ingredient;
  covered: number;
}

export function draftFormulation(launch: Launch, others: Launch[], band: CategoryLimits, opts: FormulatorOptions = {}): Omit<FormulatorDraft, "generatedAt"> {
  const sources = opts.sources ?? {};
  const cat = launch.category;
  const def = BASE[cat];
  const fromZaki = !!sources.skus;
  const skuSource = skuLabel(sources);
  const library = others.flatMap((l) => l.spec.ingredients).filter((i) => !i.isNew && !/to confirm|to source/i.test(i.name));
  const notes: string[] = [];

  // Ingredients whose cost isn't in the SKU snapshot, so it's a sample cost or an estimate Finance must confirm.
  const unpriced = new Set<string>();
  // An existing SKU as a recipe line: its cost when Zaki has one, and the portion our recipes in this category use.
  // Only SKUs our mapped products use; a flavour or finish must be weighed or poured (a "pc" match is a finished item).
  const fromSku = (word: string, fallback: { qty: number; costEgp?: number }, exclude: string[] = [], allowPieces = false): Ingredient | undefined => {
    const s = findSku(sources, word, cat, exclude);
    if (!s || !s.categories.length || (!allowPieces && s.recipeUnit !== "g" && s.recipeUnit !== "ml")) return undefined;
    const typical = typicalQty(sources, s.name, cat);
    const qty = typical?.qty ?? (s.recipeUnit === "pc" ? 1 : fallback.qty);
    let cost = s.costEgpPerRecipeUnit;
    if (cost === null) {
      unpriced.add(s.name);
      cost = fallback.costEgp ?? Math.round(between(`${launch.id}:${s.name}`, 0.25, 0.9) * 100) / 100;
      notes.push(`${s.name}: Zaki has no purchase price, so its cost (${cost} EGP per ${s.recipeUnit}) is ${fallback.costEgp !== undefined ? "the sample cost" : "an estimate"}.`);
    }
    return { name: s.name, qty, unit: typical?.unit ?? s.recipeUnit, unitCostEgp: cost, isNew: false, supplier: s.supplier ?? "Existing", supplierIsNew: false };
  };

  const base = def.ingredients.map(({ i, find, exclude }) =>
    fromZaki ? (fromSku(find, { qty: i.qty, costEgp: i.unitCostEgp }, exclude, i.unit === "pc") ?? { ...i }) : { ...i },
  );

  // Each flavour: an SKU we stock, else an ingredient another launch uses, else new (to source).
  const words = flavourWords(launch.name);
  const existing: Ingredient[] = [];
  const toSource: Ingredient[] = [];
  for (const word of words) {
    const known = library.find((i) => i.name.toLowerCase().includes(word));
    const sku = fromZaki ? fromSku(word, { qty: PORTION_G[cat], costEgp: known?.unit === "g" ? known.unitCostEgp : undefined }) : undefined;
    const match = sku ?? known;
    if (match) {
      existing.push({ ...match });
      notes.push(`${match.name} is already ${sku ? "one of our SKUs" : "on our ingredient list"} (${match.supplier}).`);
    } else {
      const cost = Math.round(between(`${launch.id}:${word}`, 0.25, 0.9) * 100) / 100;
      toSource.push({ name: `${cap(word)} (to source)`, qty: PORTION_G[cat], unit: "g", unitCostEgp: cost, isNew: true, supplier: "To source", supplierIsNew: true });
      notes.push(`${cap(word)} is new: Supply Chain sources it and Quality checks it. Its cost (${cost} EGP per g) is an estimate.`);
    }
  }
  const toppingWord = TOPPING[cat];
  const topping = toppingWord && fromZaki ? fromSku(toppingWord, { qty: 15 }) : undefined;

  // Equipment: the category's, plus what the owner listed (new equipment stays new: the tier follows the record).
  const equipment = [...def.equipment];
  for (const e of launch.spec.equipment) {
    if (!/to confirm/i.test(e.name) && !equipment.some((x) => x.name === e.name)) equipment.push(e);
    if (/to confirm/i.test(e.name)) notes.push("The idea said it needs new equipment: add the exact machine before Spec lock.");
  }

  // Candidates. "Ready now" only when it still delivers at least half the flavour; it's the same as "Full flavour"
  // when nothing is new.
  const builds: Build[] = [];
  const all = words.length || 1;
  if (toSource.length && existing.length * 2 >= words.length) {
    builds.push({ label: "Ready now", summary: "Only ingredients we already stock: no sourcing, faster to launch.", base, flavours: existing, covered: existing.length });
  }
  builds.push({
    label: "Full flavour",
    summary: toSource.length ? "Every flavour in the name, with the new ingredients sourced." : "Every flavour in the name, all from ingredients we already stock.",
    base,
    flavours: [...existing, ...toSource],
    covered: words.length,
  });
  if (topping) {
    builds.push({ label: "Signature", summary: `Full flavour plus a finish guests see (${topping.name}).`, base, flavours: [...existing, ...toSource], topping, covered: words.length });
  }

  const limit = costLimitEgp(band);
  const persona = opts.persona;
  const options: RecipeOption[] = builds.map((b) => {
    const ingredients = [...b.base, ...b.flavours, ...(b.topping ? [b.topping] : [])].map((i) => ({ ...i }));
    const costEgp = bomCostEgp({ ...launch.spec, ingredients });
    const priceOptions = priceOptionsFor(launch, ingredients, costEgp, band);
    const extras = b.flavours.length + (b.topping ? 1 : 0);
    const prepSeconds = def.prepSeconds + extras * SECONDS_PER_EXTRA;
    const newIngredients = ingredients.filter((i) => i.isNew);
    const newSuppliers = new Set(ingredients.filter((i) => i.supplierIsNew).map((i) => i.supplier));
    const newEquipment = equipment.filter((e) => e.isNew);

    const impactReasons: string[] = [];
    const coverage = Math.round((b.covered / all) * 50);
    impactReasons.push(words.length ? `Delivers ${b.covered} of ${words.length} flavour${words.length === 1 ? "" : "s"} in the name: ${coverage}/50` : "No flavour named: 50/50");
    const personaPts = persona ? 20 : 10;
    impactReasons.push(persona ? `Built for ${persona.name}: 20/20` : "No persona named for this idea: 10/20");
    const standard = priceOptions[1];
    const headroom = Math.max(0, Math.min(15, standard.marginPct - band.minMarginPct));
    const marginPts = Math.round(headroom * (20 / 15));
    impactReasons.push(`Standard price margin ${standard.marginPct}% vs the ${band.minMarginPct}% minimum: ${marginPts}/20`);
    const finishPts = b.topping ? 10 : 0;
    impactReasons.push(b.topping ? `A finish guests see: 10/10` : "No visible finish: 0/10");
    const impact = { score: Math.min(100, (words.length ? coverage : 50) + personaPts + marginPts + finishPts), reasons: impactReasons };

    const easeReasons: string[] = [];
    let ease = 100;
    if (newIngredients.length) {
      ease -= 25 * newIngredients.length;
      easeReasons.push(`${newIngredients.length} new ingredient${newIngredients.length === 1 ? "" : "s"} to source and check: −${25 * newIngredients.length}`);
    }
    if (newSuppliers.size) {
      ease -= 10 * newSuppliers.size;
      easeReasons.push(`${newSuppliers.size} new supplier${newSuppliers.size === 1 ? "" : "s"}: −${10 * newSuppliers.size}`);
    }
    if (newEquipment.length) {
      ease -= 30 * newEquipment.length;
      easeReasons.push(`${newEquipment.length} new piece${newEquipment.length === 1 ? "" : "s"} of equipment: −${30 * newEquipment.length}`);
    }
    const slower = Math.round((prepSeconds - def.prepSeconds) / 4);
    if (slower) {
      ease -= slower;
      easeReasons.push(`${prepSeconds - def.prepSeconds} s more at the station than the category's base: −${slower}`);
    }
    if (!easeReasons.length) easeReasons.push("Everything is already in store: 100");
    const within = costEgp <= limit;

    return {
      label: b.label,
      summary: b.summary,
      ingredients,
      equipment: equipment.map((e) => ({ ...e })),
      prepSeconds,
      costEgp,
      withinCostLimit: within,
      priceOptions,
      impact,
      ease: { score: Math.max(0, ease), reasons: easeReasons },
      newItems: [
        ...newIngredients.map((i) => `${plain(i.name)} (new ingredient)`),
        ...ingredients.filter((i) => i.supplierIsNew).map((i) => (i.supplier === "To source" ? `a supplier for ${plain(i.name)}` : `${i.supplier} (new supplier)`)),
        ...newEquipment.map((e) => `${e.name} (new equipment)`),
      ],
      prepMethod: prepMethodFor(cat, b.base, b.flavours, b.topping),
    };
  });

  // Recommend the best impact + ease inside Finance's cost limit; easier wins a tie.
  const ranked = options
    .map((o, i) => ({ o, i }))
    .sort((a, b) => Number(b.o.withinCostLimit) - Number(a.o.withinCostLimit) || b.o.impact.score + b.o.ease.score - (a.o.impact.score + a.o.ease.score) || b.o.ease.score - a.o.ease.score);
  const best = ranked[0];
  const rec = best.o;

  const caseAgainst: string[] = [];
  if (!rec.withinCostLimit) caseAgainst.push(`No option is inside Finance's cost limit (EGP ${limit} a unit): Finance will block it unless the recipe gets cheaper.`);
  if (rec.newItems.length) caseAgainst.push(`It needs ${rec.newItems.join(", ")}: more time before Spec lock, and each new item counts toward the tier.`);
  const runnerUp = ranked[1]?.o;
  if (runnerUp) {
    if (runnerUp.ease.score > rec.ease.score) caseAgainst.push(`"${runnerUp.label}" is easier (ease ${runnerUp.ease.score} vs ${rec.ease.score}) and could launch sooner.`);
    if (runnerUp.impact.score > rec.impact.score) caseAgainst.push(`"${runnerUp.label}" may land better with guests (impact ${runnerUp.impact.score} vs ${rec.impact.score}).`);
    if (runnerUp.costEgp < rec.costEgp) caseAgainst.push(`"${runnerUp.label}" costs EGP ${Math.round((rec.costEgp - runnerUp.costEgp) * 100) / 100} less a unit.`);
  }
  if (!persona) caseAgainst.push("No persona is named for this idea, so \"best fit with the customer\" rests on the flavours alone.");
  if (!fromZaki) caseAgainst.push("Costs are sample data until the SKU list is connected: check them with Finance.");
  const recUnpriced = rec.ingredients.filter((i) => unpriced.has(i.name) || i.isNew).length;
  if (fromZaki && recUnpriced) {
    caseAgainst.push(`${recUnpriced} of ${rec.ingredients.length} ingredient costs are sample costs or estimates (Zaki has no purchase prices for them): Finance must confirm the cost before Spec lock.`);
  }
  if (!caseAgainst.length) caseAgainst.push("Little stands against it. Taste it against the persona before Spec lock.");

  if (options.some((o) => o.priceOptions.some((p) => !p.inBand))) notes.push("The price band sets some options, so their margin isn't the target margin.");
  notes.push("The Launch Owner chooses the recipe and the price. Finance checks margin and band once it is applied.");

  const sourceParts = [fromZaki ? `${skuSource}: SKUs, costs and portions` : FORMULATOR_SOURCE, EQUIPMENT_SOURCE];
  return {
    ingredients: rec.ingredients,
    equipment: rec.equipment,
    prepSeconds: rec.prepSeconds,
    costEgp: rec.costEgp,
    priceOptions: rec.priceOptions,
    notes: [...new Set(notes)],
    source: sourceParts.join("; "),
    recipeOptions: options,
    recommended: best.i,
    caseAgainst,
    costLimit: { maxEgp: limit, source: "Finance category limits: the top of the price band less VAT, at the minimum margin" },
    ...(persona ? { persona } : {}),
    prepMethod: rec.prepMethod,
    preparedBy: "agent:formulator",
    recordVersion: launch.version,
  };
}
