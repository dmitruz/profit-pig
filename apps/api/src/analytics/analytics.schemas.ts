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
