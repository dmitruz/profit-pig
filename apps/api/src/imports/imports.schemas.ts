import { z } from 'zod';
import { idParam } from '../common/schemas.js';

export const ImportIdParamsSchema = z.object({ importId: idParam });
export type ImportIdParams = z.infer<typeof ImportIdParamsSchema>;

export const UploadQuerySchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('weekly_production'),
    /** CSV only: ISO year for rows that give iso_week without iso_year. */
    year: z.coerce.number().int().min(2000).max(2100).optional(),
  }),
  z.object({
    kind: z.literal('expenses'),
    year: z.coerce.number().int().min(2000).max(2100),
  }),
]);
export type UploadQuery = z.infer<typeof UploadQuerySchema>;

/** Records as returned by the Python parser (snake_case). */
export interface WeeklyRecord {
  iso_year: number;
  iso_week: number;
  week_start: string;
  farrowings: number | null;
  inseminations: number | null;
  pregnant_sows: number | null;
  dead_sows: number | null;
  culled_sows_sold: number | null;
  piglets_born: number | null;
  piglets_weaned: number | null;
  piglets_sold: number | null;
  weaner_inventory: number | null;
  source_row: number;
  // CSV only (null when the column is absent or the source is the weekly workbook)
  dead_piglets_0_8?: number | null;
  dead_weaners_9_35?: number | null;
  sow_inventory?: number | null;
  opening_weaner_inventory?: number | null;
}

export type ImportFormat = 'xlsx' | 'csv';

export interface ExpenseRecord {
  year: number;
  month: number;
  category_code: string;
  source_label: string | null;
  amount: string;
  currency: string;
  source_row: number;
}

export interface ParseIssue {
  code: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
  location: string | null;
  details: Record<string, unknown>;
}

export interface ValidationReport {
  kind: UploadQuery['kind'];
  format?: ImportFormat;
  year?: number;
  columns: string[];
  issues: ParseIssue[];
  records: WeeklyRecord[] | ExpenseRecord[];
  summary: { records: number; errors: number; warnings: number };
}
