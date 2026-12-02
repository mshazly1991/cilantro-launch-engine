/**
 * Measurable standards on the Launch Record (e.g. weight 180 g ± 5). The Launch Owner writes them into the
 * record before Spec lock; Quality checks them at Gate 1 (maker ≠ checker). Guardian, Training and Quality
 * packs use them after lock.
 */
import type { Standard } from "@/lib/types";

export function validateStandard(s: Standard, existing: Standard[]): string | undefined {
  if (s.attribute.trim().length < 2) return "Name what is measured, e.g. Weight or Drink temperature.";
  if (!Number.isFinite(s.target)) return "Give a target number.";
  if (!Number.isFinite(s.tolerance) || s.tolerance < 0) return "Tolerance must be 0 or more.";
  if (!s.unit.trim()) return "Give a unit, e.g. g, ml or °C.";
  if (existing.some((e) => e.attribute.trim().toLowerCase() === s.attribute.trim().toLowerCase())) {
    return `There is already a standard for ${s.attribute.trim()}. Remove it first to change it.`;
  }
  return undefined;
}

export const describeStandard = (s: Standard) => `${s.attribute} ${s.target} ${s.unit} ± ${s.tolerance}`;
