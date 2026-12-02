import type { CategoryLimits, Spec } from "@/lib/types";

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Bill-of-materials cost per unit, in EGP. */
export function bomCostEgp(spec: Spec): number {
  return round2(spec.ingredients.reduce((sum, i) => sum + i.qty * i.unitCostEgp, 0));
}

/** Gross margin % at the proposed price. 0 when there is no price yet. */
export function marginPct(spec: Spec): number {
  const price = spec.proposedPriceEgp;
  if (!price || price <= 0) return 0;
  return round2(((price - bomCostEgp(spec)) / price) * 100);
}

export function priceWithinBand(spec: Spec, band: CategoryLimits): boolean {
  const p = spec.proposedPriceEgp;
  return p >= band.priceBandMinEgp && p <= band.priceBandMaxEgp;
}
