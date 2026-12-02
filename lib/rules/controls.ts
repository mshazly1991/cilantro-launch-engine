/**
 * Pilot Analyst (level 1, suggest only): matched control stores for the chosen test stores.
 * Rule: one control per test store, from the same area if possible (similar customers), else the nearest area;
 * never a test store and never a store in another live pilot. A person accepts or ignores the suggestion.
 */
import type { Launch, Store } from "@/lib/types";

export const CONTROL_RULE = "Same area as each test store where possible, else the nearest area; never a store in another live pilot";

export function suggestControlStores(testIds: string[], stores: Store[], others: Launch[]): string[] {
  const busy = new Set(
    others
      .filter((o) => o.stage === "pilot")
      .flatMap((o) => [...(o.pilotDesign?.testStoreIds ?? []), ...(o.pilotDesign?.controlStoreIds ?? [])]),
  );
  const picked: string[] = [];
  for (const id of testIds) {
    const test = stores.find((s) => s.id === id);
    if (!test) continue;
    const free = stores
      .filter((s) => !testIds.includes(s.id) && !busy.has(s.id) && !picked.includes(s.id))
      .sort((a, b) => Math.abs(a.area - test.area) - Math.abs(b.area - test.area) || a.area - b.area || a.id.localeCompare(b.id));
    if (free[0]) picked.push(free[0].id);
  }
  return picked;
}
