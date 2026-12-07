import { z } from 'zod';
import {
  count,
  currency,
  idParam,
  isoDate,
  nonNegativeMoney,
} from '../common/schemas.js';

export const SaleIdParamsSchema = z.object({ saleId: idParam });
export type SaleIdParams = z.infer<typeof SaleIdParamsSchema>;

const SaleFields = z.object({
  category: z.enum(['piglet', 'sow', 'other']),
  saleDate: isoDate.nullable().optional(),
  periodStart: isoDate.nullable().optional(),
  quantity: count,
  avgWeightKg: nonNegativeMoney(8).nullable().optional(),
  pricePerHead: nonNegativeMoney(10).nullable().optional(),
  totalAmount: nonNegativeMoney(12),
  currency: currency.optional(),
});

const hasDate = (v: {
  saleDate?: string | null;
  periodStart?: string | null;
}) => !!(v.saleDate || v.periodStart);

export const CreateSaleSchema = SaleFields.refine(hasDate, {
  message: 'Provide saleDate (preferred) or periodStart',
  path: ['saleDate'],
});
export type CreateSaleDto = z.infer<typeof CreateSaleSchema>;

export const UpdateSaleSchema = SaleFields.partial().refine(
  (v) => Object.keys(v).length > 0,
  'Nothing to update',
);
export type UpdateSaleDto = z.infer<typeof UpdateSaleSchema>;

export const ListSalesQuerySchema = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  category: z.enum(['piglet', 'sow', 'other']).optional(),
});
export type ListSalesQuery = z.infer<typeof ListSalesQuerySchema>;
