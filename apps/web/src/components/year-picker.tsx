"use client";

import { isoWeekOf, todayIso } from "@/lib/weeks";
import { useFarm } from "./farm-context";

export function YearPicker() {
  const { year, setYear } = useFarm();
  const current = isoWeekOf(todayIso()).year;
  const years = Array.from({ length: 6 }, (_, i) => current - i);
  return (
    <label className="flex items-center gap-2 text-sm text-stone-600">
      Year
      <select
        value={year}
        onChange={(e) => setYear(Number(e.target.value))}
        className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-stone-900"
      >
        {years.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </label>
  );
}
