import { isoWeekStart, isoWeeksInYear } from './iso-week.js';

describe('ISO weeks', () => {
  it('week 1 of 2025 starts on Monday 2024-12-30 (matches the 2025 production file)', () => {
    expect(isoWeekStart(2025, 1).toISOString().slice(0, 10)).toBe('2024-12-30');
    expect(isoWeekStart(2025, 52).toISOString().slice(0, 10)).toBe(
      '2025-12-22',
    );
  });

  it.each([
    [2020, 53],
    [2025, 52],
    [2026, 53],
    [2027, 52],
  ])('%i has %i ISO weeks', (year, weeks) => {
    expect(isoWeeksInYear(year)).toBe(weeks);
  });
});
