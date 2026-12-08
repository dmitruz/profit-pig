import { z } from 'zod';
import {
  currency,
  decimal,
  idParam,
  isoDate,
  nonNegativeMoney,
} from '../common/schemas.js';

export const FeedIdParamsSchema = z.object({ feedUsageId: idParam });
export type FeedIdParams = z.infer<typeof FeedIdParamsSchema>;

const Fields = z.object({
  periodStart: isoDate,
  periodEnd: isoDate,
  animalGroup: z
    .enum(['sows', 'boars', 'piglets', 'weaners', 'gilts', 'whole_farm'])
    .nullable()
    .optional(),
  feedType: z.string().trim().min(1).max(100),
  quantityKg: decimal(11, 3),
  totalCost: nonNegativeMoney(12).nullable().optional(),
  unitPricePerKg: decimal(8, 4).nullable().optional(),
  currency: currency.optional(),
});
const order = (v: { periodStart?: string; periodEnd?: string }) =>
  !v.periodStart || !v.periodEnd || v.periodEnd >= v.periodStart;

export const CreateFeedSchema = Fields.refine(order, {
  message: 'periodEnd must not be before periodStart',
  path: ['periodEnd'],
});
export type CreateFeedDto = z.infer<typeof CreateFeedSchema>;
export const UpdateFeedSchema = Fields.partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update')
  .refine(order, {
    message: 'periodEnd must not be before periodStart',
    path: ['periodEnd'],
  });
export type UpdateFeedDto = z.infer<typeof UpdateFeedSchema>;

export const ListFeedQuerySchema = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  feedType: z.string().max(100).optional(),
});
export type ListFeedQuery = z.infer<typeof ListFeedQuerySchema>;
