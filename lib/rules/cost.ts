import type { CategoryLimits, Spec } from "@/lib/types";

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Bill-of-materials cost per unit, in EGP. */
export function bomCostEgp(spec: Spec): number {
  return round2(spec.ingredients.reduce((sum, i) => sum + i.qty * i.unitCostEgp, 0));
}

/** Egypt VAT. Menu prices include it; margin is worked out on the net price. */
export const VAT_RATE = 0.14;

/** Menu price without VAT (price ÷ 1.14). */
export function netPriceEgp(spec: Spec): number {
  return round2(spec.proposedPriceEgp / (1 + VAT_RATE));
}

/** Gross margin % on the net price (after VAT). 0 when there is no price yet. */
export function marginPct(spec: Spec): number {
  const price = spec.proposedPriceEgp;
  if (!price || price <= 0) return 0;
  const net = price / (1 + VAT_RATE);
  return round2(((net - bomCostEgp(spec)) / net) * 100);
}

export function priceWithinBand(spec: Spec, band: CategoryLimits): boolean {
  const p = spec.proposedPriceEgp;
  return p >= band.priceBandMinEgp && p <= band.priceBandMaxEgp;
}
