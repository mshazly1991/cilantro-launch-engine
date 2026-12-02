/**
 * Calendar rules: store notice before a pilot (working days, Sunday to Thursday in Egypt),
 * pilot-end reminders and the 48-hour council deadlock timer. Pure functions.
 */
import type { GateState, Launch, Tier } from "@/lib/types";
import { cairoDate } from "@/lib/rules/dates";

export const DEFAULT_NOTICE_WORKING_DAYS = 5;
export const DEADLOCK_HOURS = 48;
export const REMINDER_DAYS = [3, 2, 1];

/** Friday and Saturday are the weekend. */
export const isWorkingDay = (iso: string) => {
  const day = new Date(`${iso.slice(0, 10)}T00:00:00Z`).getUTCDay();
  return day !== 5 && day !== 6;
};

/** The date N working days after `iso` (YYYY-MM-DD). */
export function addWorkingDays(iso: string, n: number): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  let left = n;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (isWorkingDay(d.toISOString())) left -= 1;
  }
  return d.toISOString().slice(0, 10);
}

/** Earliest pilot start: N working days after Gate 1, so stores get notice. */
export function earliestPilotStart(launch: Launch, noticeDays = DEFAULT_NOTICE_WORKING_DAYS): string | undefined {
  if (!launch.lockedAt || Number.isNaN(Date.parse(launch.lockedAt.slice(0, 10)))) return undefined;
  // Count from the Cairo date Gate 1 passed on, not the UTC one.
  return addWorkingDays(cairoDate(launch.lockedAt), noticeDays);
}

export function noticeOk(launch: Launch, today: string, noticeDays = DEFAULT_NOTICE_WORKING_DAYS): boolean {
  if (launch.urgent) return true;
  const earliest = earliestPilotStart(launch, noticeDays);
  return Boolean(earliest && today >= earliest);
}

/** The reminder due now, if any: the pilot ends in 3, 2 or 1 days and that reminder hasn't gone out. */
export function reminderDue(launch: Launch, daysRun: number): number | undefined {
  if (launch.stage !== "pilot" || daysRun <= 0) return undefined;
  const left = (launch.pilotDesign?.durationDays ?? 14) - daysRun;
  if (!REMINDER_DAYS.includes(left)) return undefined;
  if (launch.pilotReminders?.some((r) => r.daysLeft === left)) return undefined;
  return left;
}

/** Tier 2: the council approves in writing within 24 hours of the submission. */
export const WRITTEN_WINDOW_HOURS = 24;

export function writtenWindowEnds(state: GateState): string | undefined {
  if (!state.proposedAt) return undefined;
  return new Date(Date.parse(state.proposedAt) + WRITTEN_WINDOW_HOURS * 3_600_000).toISOString();
}

/** A Tier 2 written round where some seats still haven't decided 24 hours after submission becomes a council meeting. */
export function writtenWindowDue(state: GateState, tier: Tier, seatCount: number, pendingSeats: number, nowIso: string): boolean {
  if (tier !== 2 || seatCount < 2 || pendingSeats === 0 || state.status !== "in_review") return false;
  if (state.meeting?.round === state.round) return false;
  const ends = writtenWindowEnds(state);
  return Boolean(ends && Date.parse(nowIso) >= Date.parse(ends));
}

/** A council meeting with no decision 48 hours after the objection goes to the CEO. */
export function deadlockDue(state: GateState, nowIso: string): boolean {
  const m = state.meeting;
  if (!m || m.round !== state.round || state.status !== "in_review" || state.escalatedAt) return false;
  return Date.parse(nowIso) - Date.parse(m.at) >= DEADLOCK_HOURS * 3_600_000;
}
