import { z } from 'zod';
import {
  count,
  currency,
  idParam,
  isoDate,
  nonNegativeMoney,
} from '../common/schemas.js';

export const SemenIdParamsSchema = z.object({ semenUsageId: idParam });
export type SemenIdParams = z.infer<typeof SemenIdParamsSchema>;

const Fields = z.object({
  weekStart: isoDate,
  semenType: z.string().trim().max(100).nullable().optional(),
  supplier: z.string().trim().max(150).nullable().optional(),
  dosesOrdered: count.default(0),
  dosesUsed: count.default(0),
  pricePerDose: nonNegativeMoney(10).nullable().optional(),
  totalAmount: nonNegativeMoney(12).nullable().optional(),
  currency: currency.optional(),
});
const monday = (v: { weekStart?: string }) =>
  !v.weekStart || new Date(`${v.weekStart}T00:00:00Z`).getUTCDay() === 1;

export const CreateSemenSchema = Fields.refine(monday, {
  message: 'weekStart must be a Monday (ISO week start)',
  path: ['weekStart'],
});
export type CreateSemenDto = z.infer<typeof CreateSemenSchema>;
export const UpdateSemenSchema = Fields.partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update')
  .refine(monday, {
    message: 'weekStart must be a Monday (ISO week start)',
    path: ['weekStart'],
  });
export type UpdateSemenDto = z.infer<typeof UpdateSemenSchema>;

export const ListSemenQuerySchema = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
});
export type ListSemenQuery = z.infer<typeof ListSemenQuerySchema>;
