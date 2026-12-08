import { z } from 'zod';

/** Money / precision values travel as decimal strings to avoid binary floating point. */
export const money = (maxIntDigits = 12) =>
  z
    .union([z.string(), z.number()])
    .transform((v) => (typeof v === 'number' ? v.toString() : v.trim()))
    .pipe(
      z
        .string()
        .regex(
          new RegExp(`^-?\\d{1,${maxIntDigits}}(\\.\\d{1,2})?$`),
          'Decimal with up to 2 decimals',
        ),
    );

export const nonNegativeMoney = (maxIntDigits = 12) =>
  money(maxIntDigits).refine((v) => !v.startsWith('-'), 'Must not be negative');

export const isoDate = z.iso.date(); // YYYY-MM-DD
export const count = z.number().int().nonnegative();
export const currency = z.string().regex(/^[A-Z]{3}$/, 'ISO 4217, e.g. EUR');
export const idParam = z
  .string()
  .regex(/^[1-9][0-9]{0,18}$/, 'Invalid id')
  .transform((v) => BigInt(v));

/** Prisma returns DATE columns as JS Dates at UTC midnight. */
export const toIsoDate = (d: Date | null): string | null =>
  d ? d.toISOString().slice(0, 10) : null;
export const fromIsoDate = (s: string): Date => new Date(`${s}T00:00:00.000Z`);

/** Non-negative decimal string with a given precision, e.g. kilograms (3 places) or unit prices (4 places). */
export const decimal = (maxIntDigits: number, places: number) =>
  z
    .union([z.string(), z.number()])
    .transform((v) => (typeof v === 'number' ? v.toString() : v.trim()))
    .pipe(
      z
        .string()
        .regex(
          new RegExp(`^\\d{1,${maxIntDigits}}(\\.\\d{1,${places}})?$`),
          `Non-negative decimal with up to ${places} decimals`,
        ),
    );
