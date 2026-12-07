import { z } from 'zod';
import { count } from '../common/schemas.js';

export const WeekParamsSchema = z.object({
  isoYear: z.coerce.number().int().min(2000).max(2100),
  isoWeek: z.coerce.number().int().min(1).max(53),
});
export type WeekParams = z.infer<typeof WeekParamsSchema>;

/** Flow counts default to 0 (as in schema.md); stock levels are nullable (unknown != 0). */
export const UpsertWeekSchema = z.object({
  farrowings: count.default(0),
  inseminations: count.default(0),
  pregnantSows: count.nullable().default(null),
  sowInventory: count.nullable().default(null),
  deadSows: count.default(0),
  culledSowsSold: count.default(0),
  pigletsBorn: count.default(0),
  deadPiglets0To8: count.default(0),
  pigletsWeaned: count.default(0),
  deadWeaners9To35: count.default(0),
  pigletsSold: count.default(0),
  openingWeanerInventory: count.nullable().default(null),
  closingWeanerInventory: count.nullable().default(null),
});
export type UpsertWeekDto = z.infer<typeof UpsertWeekSchema>;

export const ListWeeksQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});
export type ListWeeksQuery = z.infer<typeof ListWeeksQuerySchema>;
