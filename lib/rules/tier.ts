import type { CategoryLimits, Spec, Tier } from "@/lib/types";
import { priceWithinBand } from "@/lib/rules/cost";
import { egp } from "@/lib/format";

export interface TierResult {
  tier: Tier;
  reasons: string[];
}

/**
 * Risk tier, computed from the Launch Record. Never set by hand (integrity rule 10).
 *  3 Bet:            new equipment, new category, new partner, capex, or price outside band
 *  2 New ingredient: any new ingredient or supplier, all equipment existing
 *  1 Variation:      existing ingredients and equipment, price within band
 */
export function computeTier(spec: Spec, band: CategoryLimits): TierResult {
  const bet: string[] = [];
  for (const e of spec.equipment) if (e.isNew) bet.push(`New equipment: ${e.name}`);
  if (spec.newCategory) bet.push("New category for the menu");
  if (spec.newPartner) bet.push("New partner");
  if (spec.capexEgp > 0) bet.push(`Capex of ${egp(spec.capexEgp)}`);
  if (!priceWithinBand(spec, band)) {
    bet.push(
      `Price ${egp(spec.proposedPriceEgp)} is outside the band ${egp(band.priceBandMinEgp)}–${egp(band.priceBandMaxEgp)}`,
    );
  }
  if (bet.length > 0) return { tier: 3, reasons: bet };

  const newIngredient: string[] = [];
  for (const i of spec.ingredients) {
    if (i.isNew) newIngredient.push(`New ingredient: ${i.name}`);
    if (i.supplierIsNew) newIngredient.push(`New supplier: ${i.supplier || i.name}`);
  }
  if (newIngredient.length > 0) return { tier: 2, reasons: newIngredient };

  return { tier: 1, reasons: ["Existing ingredients and equipment, price within band"] };
}
