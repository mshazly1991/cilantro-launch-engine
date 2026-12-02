/**
 * Calendar dates in Egypt time. Timestamps are stored in UTC (ISO), but working days, notice periods,
 * months and quarters follow the Cairo calendar: 00:30 on a Sunday in Cairo is Sunday, not Saturday.
 */
export const TIME_ZONE = "Africa/Cairo";

const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** YYYY-MM-DD in Cairo for an ISO timestamp. A bare date is returned as it is. */
export function cairoDate(iso: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso.slice(0, 10);
  return fmt.format(new Date(t));
}

/** Today's date in Cairo. */
export const cairoToday = () => cairoDate(new Date().toISOString());
