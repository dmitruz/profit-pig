import { z } from 'zod';
import { currency, idParam, isoDate, money } from '../common/schemas.js';

export const ExpenseIdParamsSchema = z.object({ expenseId: idParam });
export type ExpenseIdParams = z.infer<typeof ExpenseIdParamsSchema>;

const ExpenseFields = z.object({
  categoryCode: z.string().min(1).max(50),
  periodStart: isoDate,
  periodEnd: isoDate.nullable().optional(),
  amount: money(12), // negative allowed for refunds/corrections
  currency: currency.optional(), // defaults to the farm currency
  description: z.string().max(255).nullable().optional(),
  notes: z.string().max(5000).nullable().optional(),
});

const periodOrder = (v: { periodStart?: string; periodEnd?: string | null }) =>
  !v.periodStart || !v.periodEnd || v.periodEnd >= v.periodStart;

export const CreateExpenseSchema = ExpenseFields.refine(periodOrder, {
  message: 'periodEnd must not be before periodStart',
  path: ['periodEnd'],
});
export type CreateExpenseDto = z.infer<typeof CreateExpenseSchema>;

export const UpdateExpenseSchema = ExpenseFields.partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update')
  .refine(periodOrder, {
    message: 'periodEnd must not be before periodStart',
    path: ['periodEnd'],
  });
export type UpdateExpenseDto = z.infer<typeof UpdateExpenseSchema>;

export const ListExpensesQuerySchema = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  category: z.string().max(50).optional(),
});
export type ListExpensesQuery = z.infer<typeof ListExpensesQuerySchema>;
