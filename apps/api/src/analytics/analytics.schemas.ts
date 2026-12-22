import { z } from 'zod';
import { isoDate, money } from '../common/schemas.js';

const period = {
  from: isoDate,
  to: isoDate,
};
const periodOrder = (v: { from: string; to: string }) => v.to >= v.from;

export const PeriodQuerySchema = z
  .object(period)
  .refine(periodOrder, { message: 'to must not be before from', path: ['to'] });
export type PeriodQuery = z.infer<typeof PeriodQuerySchema>;

export const SimulationSchema = z
  .object({
    ...period,
    scenario: z.discriminatedUnion('type', [
      z.object({ type: z.literal('feed_price_change'), changePct: money(4) }),
      z.object({
        type: z.literal('piglet_price_change'),
        changePerPiglet: money(6),
      }),
    ]),
  })
  .refine(periodOrder, { message: 'to must not be before from', path: ['to'] });
export type SimulationDto = z.infer<typeof SimulationSchema>;

export const FORECAST_TARGETS = [
  'farrowings',
  'piglets_born',
  'piglets_weaned',
  'piglets_sold',
] as const;

export const ForecastQuerySchema = z.object({
  target: z.enum(FORECAST_TARGETS).default('piglets_weaned'),
  horizon: z.coerce.number().int().min(1).max(16).default(8),
});
export type ForecastQuery = z.infer<typeof ForecastQuerySchema>;
