/** Monday (UTC) of the given ISO-8601 week. */
export function isoWeekStart(isoYear: number, isoWeek: number): Date {
  const jan4 = new Date(Date.UTC(isoYear, 0, 4));
  const jan4Weekday = jan4.getUTCDay() || 7; // Mon=1..Sun=7
  const week1Monday = new Date(jan4);
  week1Monday.setUTCDate(jan4.getUTCDate() - (jan4Weekday - 1));
  const result = new Date(week1Monday);
  result.setUTCDate(week1Monday.getUTCDate() + (isoWeek - 1) * 7);
  return result;
}

/** 52 or 53. December 28 is always in the last ISO week of its year. */
export function isoWeeksInYear(isoYear: number): number {
  const dec28 = new Date(Date.UTC(isoYear, 11, 28));
  const start = isoWeekStart(isoYear, 1);
  return Math.floor((dec28.getTime() - start.getTime()) / (7 * 86_400_000)) + 1;
}
