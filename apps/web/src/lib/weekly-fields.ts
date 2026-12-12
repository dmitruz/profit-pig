import type { WeekCounts } from "./types";

export type WeekField = {
  key: keyof WeekCounts;
  label: string;
  hint: string;
  /** Stock counts are optional; empty means "not counted", not zero. */
  optional?: boolean;
};

export const WEEK_GROUPS: { title: string; description?: string; fields: WeekField[] }[] = [
  {
    title: "Sows",
    fields: [
      { key: "sowInventory", label: "Sows in the herd", hint: "Count at the end of the week.", optional: true },
      { key: "inseminations", label: "Inseminations", hint: "Sows inseminated this week." },
      { key: "farrowings", label: "Farrowings", hint: "Sows that gave birth this week." },
      { key: "deadSows", label: "Sows died", hint: "Including put down." },
      { key: "culledSowsSold", label: "Sows sold for slaughter", hint: "Culled sows sold." },
    ],
  },
  {
    title: "Piglets",
    fields: [
      { key: "pigletsBorn", label: "Piglets born", hint: "All piglets born this week." },
      { key: "deadPiglets0To8", label: "Piglets died before weaning", hint: "In the farrowing pen (0–8 kg)." },
      { key: "pigletsWeaned", label: "Piglets weaned", hint: "Moved from sows to weaner pens." },
      { key: "deadWeaners9To35", label: "Weaners died", hint: "After weaning, before sale (9–35 kg)." },
      { key: "pigletsSold", label: "Piglets sold", hint: "Number of head that left the farm." },
    ],
  },
  {
    title: "Stock counts (optional)",
    description: "Fill in if you count your weaner pens. It helps check that the numbers add up.",
    fields: [
      { key: "pregnantSows", label: "Pregnant sows", hint: "Confirmed pregnant at the end of the week.", optional: true },
      { key: "openingWeanerInventory", label: "Weaners at start of week", hint: "Head in weaner pens on Monday.", optional: true },
      { key: "closingWeanerInventory", label: "Weaners at end of week", hint: "Head in weaner pens on Sunday.", optional: true },
    ],
  },
];

export const ALL_WEEK_FIELDS = WEEK_GROUPS.flatMap((g) => g.fields);

export type WeekFormValues = Record<keyof WeekCounts, string>;

export function toFormValues(record?: Partial<WeekCounts> | null): WeekFormValues {
  return Object.fromEntries(
    ALL_WEEK_FIELDS.map((f) => {
      const v = record?.[f.key];
      return [f.key, v === null || v === undefined ? "" : String(v)];
    }),
  ) as WeekFormValues;
}

/**
 * Builds the PUT body. Empty flow counts become 0, empty stock counts become
 * null (unknown). Returns an error message for anything that is not a whole number.
 */
export function toWeekBody(values: WeekFormValues): { body: WeekCounts } | { error: string } {
  const body: Record<string, number | null> = {};
  for (const field of ALL_WEEK_FIELDS) {
    const raw = values[field.key].trim();
    if (raw === "") {
      body[field.key] = field.optional ? null : 0;
      continue;
    }
    if (!/^\d+$/.test(raw)) return { error: `"${field.label}" must be a whole number (0 or more).` };
    body[field.key] = Number(raw);
  }
  return { body: body as WeekCounts };
}
