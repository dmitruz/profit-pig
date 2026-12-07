import { z } from 'zod';

export const CreateFarmSchema = z.object({
  name: z.string().trim().min(1).max(200),
  countryCode: z
    .string()
    .regex(/^[A-Z]{2}$/, 'ISO 3166-1 alpha-2, e.g. DK')
    .optional(),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/, 'ISO 4217, e.g. EUR')
    .default('EUR'),
  sowCapacity: z.number().int().nonnegative().optional(),
  boarCount: z.number().int().nonnegative().optional(),
  farmType: z.enum(['sow_to_weaner']).default('sow_to_weaner'),
});
export type CreateFarmDto = z.infer<typeof CreateFarmSchema>;
