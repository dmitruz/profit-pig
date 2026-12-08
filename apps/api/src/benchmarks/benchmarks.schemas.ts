import { z } from 'zod';

export const ListBenchmarksQuerySchema = z.object({
  countryCode: z
    .string()
    .regex(/^[A-Z]{2}$/, 'ISO 3166-1 alpha-2, e.g. DK')
    .optional(),
  farmType: z.string().min(1).max(50).optional(),
  kpiCode: z.string().min(1).max(100).optional(),
  includeRetired: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});
export type ListBenchmarksQuery = z.infer<typeof ListBenchmarksQuerySchema>;
