/**
 * Guardian agent (Rollout and Sustain, Level 3: act and report). Once per on-menu day it checks every store
 * where the product is on: complaints, stock and store audits, against the measurable standards.
 * It raises a flag with the store and the evidence, and tells the owning team. It never pulls a product
 * and never signs off food safety: Quality and Ops decide. Rule-based, on sample data for now.
 */
import type { GuardianFlag, Launch, Store } from "@/lib/types";
import { between } from "@/lib/rules/pilot";

export const GUARDIAN_SOURCES = {
  complaints: "Complaints log – sample data",
  stock: "Store stock counts – sample data",
  audit: "Store audit – sample data",
} as const;

/** A spike is complaints at 1.5× the Quality baseline or more. */
export const SPIKE_FACTOR = 1.5;
/** Fewer days of stock than this at a store is a stock-out risk. */
export const MIN_COVER_DAYS = 2;

export type FlagDraft = Omit<GuardianFlag, "id" | "raisedAt" | "status">;

const r1 = (n: number) => Math.round(n * 10) / 10;

/** The checks for one on-menu day. Deterministic for a launch, store and day. */
export function scanDay(launch: Launch, stores: Store[], liveIds: string[], day: number, complaintsBaseline: number): FlagDraft[] {
  const flags: FlagDraft[] = [];
  const forecast = Math.max(1, launch.spec.forecastUnitsPerStorePerDay);
  for (const id of liveIds) {
    const store = stores.find((s) => s.id === id);
    const name = store?.name ?? id;
    const key = `${launch.id}:${id}:${day}`;
    const units = Math.max(1, Math.round(forecast * between(`${key}:units`, 0.8, 1.2)));

    // Complaints over the last 30 days (whole complaints, so the rate matches the count): usually at or under
    // the baseline; now and then a spike.
    const spike = between(`${key}:spike`, 0, 1) < 0.04;
    const rate = complaintsBaseline * (spike ? between(`${key}:c`, SPIKE_FACTOR + 0.2, 3) : between(`${key}:c`, 0, 1.2));
    const units30 = units * 30;
    const count = Math.round((rate * units30) / 1000);
    const per1000 = r1((count / units30) * 1000);
    if (complaintsBaseline > 0 && count > 0 && per1000 >= complaintsBaseline * SPIKE_FACTOR) {
      flags.push({
        kind: "complaints",
        storeId: id,
        day,
        evidence: `${name}: ${count} complaint${count === 1 ? "" : "s"} on about ${units30.toLocaleString("en-US")} units over the 30 days to day ${day}, ${per1000} per 1,000`,
        standard: `Quality baseline ${complaintsBaseline} per 1,000; a spike is ${SPIKE_FACTOR}× that (${r1(complaintsBaseline * SPIKE_FACTOR)})`,
        source: GUARDIAN_SOURCES.complaints,
        ownerRole: "quality",
      });
    }

    // Stock: days of cover left at the store.
    const short = between(`${key}:short`, 0, 1) < 0.03;
    const cover = r1(short ? between(`${key}:cover`, 0.3, MIN_COVER_DAYS - 0.1) : between(`${key}:cover`, 3, 12));
    if (cover < MIN_COVER_DAYS) {
      flags.push({
        kind: "stock",
        storeId: id,
        day,
        evidence: `${name}: ${cover} days of stock left on day ${day} (about ${Math.round(cover * units)} units)`,
        standard: `At least ${MIN_COVER_DAYS} days of cover at every store`,
        source: GUARDIAN_SOURCES.stock,
        ownerRole: "supply",
      });
    }

    // Audit: each store is audited once a week; a measured standard outside its tolerance is a miss.
    const auditDay = Math.floor(between(`${launch.id}:${id}:auditday`, 0, 7));
    const standards = launch.spec.standards ?? [];
    if (day % 7 === auditDay && standards.length) {
      const s = standards[Math.floor(between(`${key}:std`, 0, standards.length)) % standards.length];
      const miss = between(`${key}:miss`, 0, 1) < 0.15;
      const off = miss ? between(`${key}:off`, 1.2, 2) : between(`${key}:off`, 0, 0.9);
      const sign = between(`${key}:sign`, 0, 1) < 0.5 ? -1 : 1;
      const measured = r1(s.target + sign * off * s.tolerance);
      if (Math.abs(measured - s.target) > s.tolerance) {
        flags.push({
          kind: "audit",
          storeId: id,
          day,
          evidence: `${name}: ${s.attribute} measured ${measured} ${s.unit} at the day-${day} audit`,
          standard: `${s.attribute} ${s.target} ± ${s.tolerance} ${s.unit} (from the locked record)`,
          source: GUARDIAN_SOURCES.audit,
          ownerRole: "quality",
        });
      }
    }
  }
  return flags;
}
