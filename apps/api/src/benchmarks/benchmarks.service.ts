import { Injectable } from '@nestjs/common';
import { fromIsoDate, toIsoDate } from '../common/schemas.js';
import type { Benchmark, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ListBenchmarksQuery } from './benchmarks.schemas.js';

/** Worker contract (profit_analytics.cli `benchmarks`): KPI code → range and its status. */
export interface WorkerBenchmark {
  lower: string | null;
  upper: string | null;
  target: string | null;
  status: 'provisional' | 'verified';
  source: string;
}

const dec = (v: Prisma.Decimal | null) => (v === null ? null : v.toString());

const toDto = (b: Benchmark) => ({
  id: b.id.toString(),
  countryCode: b.countryCode,
  farmType: b.farmType,
  kpiCode: b.kpiCode,
  lowerBound: dec(b.lowerBound),
  targetValue: dec(b.targetValue),
  upperBound: dec(b.upperBound),
  unit: b.unit,
  sourceName: b.sourceName,
  sourceUrl: b.sourceUrl,
  referenceYear: b.referenceYear,
  validFrom: toIsoDate(b.validFrom),
  validTo: toIsoDate(b.validTo),
  validationStatus: b.validationStatus,
  notes: b.notes,
});

/**
 * Preference when several rows match one KPI: country-specific over generic, verified over
 * provisional, then the most recent valid_from / reference_year.
 */
const rank = (b: Benchmark): number[] => [
  b.countryCode ? 1 : 0,
  b.validationStatus === 'verified' ? 1 : 0,
  b.validFrom?.getTime() ?? 0,
  b.referenceYear ?? 0,
];
const better = (a: Benchmark, b: Benchmark) => {
  const ra = rank(a);
  const rb = rank(b);
  for (let i = 0; i < ra.length; i++) {
    if (ra[i] !== rb[i]) return ra[i]! > rb[i]!;
  }
  return false;
};

@Injectable()
export class BenchmarksService {
  constructor(private readonly prisma: PrismaService) {}

  async list(q: ListBenchmarksQuery) {
    const rows = await this.prisma.benchmark.findMany({
      where: {
        ...(q.countryCode
          ? { OR: [{ countryCode: q.countryCode }, { countryCode: null }] }
          : {}),
        ...(q.farmType ? { farmType: q.farmType } : {}),
        ...(q.kpiCode ? { kpiCode: q.kpiCode } : {}),
        ...(q.includeRetired ? {} : { validationStatus: { not: 'retired' } }),
      },
      orderBy: [{ kpiCode: 'asc' }, { countryCode: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toDto);
  }

  /** The one range per KPI that applies to this farm for a period overlapping [from, to]. */
  async forFarm(
    farmId: bigint,
    period: { from: string; to: string },
  ): Promise<{
    rows: ReturnType<typeof toDto>[];
    worker: Record<string, WorkerBenchmark>;
  }> {
    const farm = await this.prisma.farm.findUniqueOrThrow({
      where: { id: farmId },
      select: { countryCode: true, farmType: true },
    });
    // Generic rows (country_code NULL) apply to every farm; country rows only to that country.
    const candidates = await this.prisma.benchmark.findMany({
      where: {
        farmType: farm.farmType,
        validationStatus: { not: 'retired' },
        AND: [
          {
            OR: [
              { countryCode: null },
              ...(farm.countryCode ? [{ countryCode: farm.countryCode }] : []),
            ],
          },
          {
            OR: [
              { validFrom: null },
              { validFrom: { lte: fromIsoDate(period.to) } },
            ],
          },
          {
            OR: [
              { validTo: null },
              { validTo: { gte: fromIsoDate(period.from) } },
            ],
          },
        ],
      },
    });

    const chosen = new Map<string, Benchmark>();
    for (const b of candidates) {
      const cur = chosen.get(b.kpiCode);
      if (!cur || better(b, cur)) chosen.set(b.kpiCode, b);
    }
    const rows = [...chosen.values()].sort((a, b) =>
      a.kpiCode.localeCompare(b.kpiCode),
    );
    return {
      rows: rows.map(toDto),
      worker: Object.fromEntries(
        rows.map((b) => [
          b.kpiCode,
          {
            lower: dec(b.lowerBound),
            upper: dec(b.upperBound),
            target: dec(b.targetValue),
            status:
              b.validationStatus === 'verified' ? 'verified' : 'provisional',
            source: b.sourceName,
          },
        ]),
      ),
    };
  }
}
