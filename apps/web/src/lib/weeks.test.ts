import { describe, expect, it } from "vitest";
import { isoWeekOf, isoWeekStart, monthRange, weeksInIsoYear, yearPeriod } from "./weeks";

describe("ISO weeks", () => {
  it("finds the Monday of week 1", () => {
    expect(isoWeekStart(2025, 1)).toBe("2024-12-30");
    expect(isoWeekStart(2026, 1)).toBe("2025-12-29");
    expect(isoWeekStart(2027, 1)).toBe("2027-01-04");
  });

  it("knows 52- and 53-week years", () => {
    expect(weeksInIsoYear(2025)).toBe(52);
    expect(weeksInIsoYear(2026)).toBe(53);
  });

  it("maps dates to ISO year and week across the new year", () => {
    expect(isoWeekOf("2025-12-29")).toEqual({ year: 2026, week: 1 });
    expect(isoWeekOf("2027-01-03")).toEqual({ year: 2026, week: 53 });
    expect(isoWeekOf("2026-12-12")).toEqual({ year: 2026, week: 50 });
  });
});

describe("yearPeriod", () => {
  it("covers every ISO week and every calendar month of the year", () => {
    expect(yearPeriod(2025)).toEqual({ from: "2024-12-30", to: "2025-12-28", weeks: 52 });
    expect(yearPeriod(2026)).toEqual({ from: "2025-12-29", to: "2026-12-31", weeks: 53 });
    expect(yearPeriod(2027)).toEqual({ from: "2027-01-01", to: "2027-12-31", weeks: 52 });
  });

  it("leaves no gap and no overlap between consecutive years", () => {
    for (let y = 2020; y < 2035; y++) {
      const next = yearPeriod(y + 1).from;
      const dayAfter = new Date(`${yearPeriod(y).to}T00:00:00Z`);
      dayAfter.setUTCDate(dayAfter.getUTCDate() + 1);
      expect(dayAfter.toISOString().slice(0, 10)).toBe(next);
      // The last ISO week of the year starts inside its period.
      expect(isoWeekStart(y, weeksInIsoYear(y)) <= yearPeriod(y).to).toBe(true);
      expect(`${y}-01-01` >= yearPeriod(y).from).toBe(true);
    }
  });
});

describe("monthRange", () => {
  it("returns the first and last day, including leap years", () => {
    expect(monthRange("2028-02")).toEqual({ start: "2028-02-01", end: "2028-02-29" });
    expect(monthRange("2026-12")).toEqual({ start: "2026-12-01", end: "2026-12-31" });
  });
});
