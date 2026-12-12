/** ISO-8601 week helpers. All dates are handled as UTC calendar dates (YYYY-MM-DD). */

const DAY_MS = 24 * 60 * 60 * 1000;

export const toIsoDate = (d: Date): string => d.toISOString().slice(0, 10);
const fromIsoDate = (s: string): Date => new Date(`${s}T00:00:00.000Z`);

/** Monday of ISO week `week` in ISO year `year`. */
export function isoWeekStart(year: number, week: number): string {
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const mondayOfWeek1 = jan4.getTime() - ((jan4.getUTCDay() + 6) % 7) * DAY_MS;
  return toIsoDate(new Date(mondayOfWeek1 + (week - 1) * 7 * DAY_MS));
}

/** Number of ISO weeks (52 or 53) in an ISO year. */
export function weeksInIsoYear(year: number): number {
  const dec28 = isoWeekOf(toIsoDate(new Date(Date.UTC(year, 11, 28))));
  return dec28.week;
}

/** ISO year and week that contain the given date. */
export function isoWeekOf(date: string): { year: number; week: number } {
  const d = fromIsoDate(date);
  const thursday = new Date(d.getTime() + (3 - ((d.getUTCDay() + 6) % 7)) * DAY_MS);
  const year = thursday.getUTCFullYear();
  const week1Start = fromIsoDate(isoWeekStart(year, 1));
  return { year, week: Math.floor((thursday.getTime() - week1Start.getTime()) / (7 * DAY_MS)) + 1 };
}

export function addDays(date: string, days: number): string {
  return toIsoDate(new Date(fromIsoDate(date).getTime() + days * DAY_MS));
}

/** Start of the dashboard year: Jan 1, or Monday of ISO week 1 if that is earlier. */
function yearStart(year: number): string {
  const jan1 = `${year}-01-01`;
  const week1 = isoWeekStart(year, 1);
  return week1 < jan1 ? week1 : jan1;
}

/**
 * The dashboard period for a year. It holds every ISO week of that year
 * (weekly records are keyed by ISO week) and every calendar month (costs are
 * usually entered per month, dated the 1st). Consecutive years never overlap.
 */
export function yearPeriod(year: number): { from: string; to: string; weeks: number } {
  return { from: yearStart(year), to: addDays(yearStart(year + 1), -1), weeks: weeksInIsoYear(year) };
}

/** First and last day of a calendar month given as YYYY-MM. */
export function monthRange(month: string): { start: string; end: string } {
  const [y, m] = month.split("-").map(Number);
  return {
    start: toIsoDate(new Date(Date.UTC(y, m - 1, 1))),
    end: toIsoDate(new Date(Date.UTC(y, m, 0))),
  };
}

export const todayIso = (): string => toIsoDate(new Date());
