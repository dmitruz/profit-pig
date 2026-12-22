import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { BenchmarksService } from '../benchmarks/benchmarks.service.js';
import { fromIsoDate, toIsoDate } from '../common/schemas.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  ForecastQuery,
  PeriodQuery,
  SimulationDto,
} from './analytics.schemas.js';
import {
  IntelligenceClient,
  type WorkerResponse,
} from './intelligence.client.js';

/** Inputs sent to the worker use its snake_case contract. Missing data is null, never 0. */
export interface ProductionInputs {
  farrowings: number | null;
  inseminations: number | null;
  piglets_born: number | null;
  dead_piglets_0_8: number | null;
  piglets_weaned: number | null;
  dead_weaners_9_35: number | null;
  piglets_sold: number | null;
  dead_sows: number | null;
  culled_sows_sold: number | null;
  average_sow_inventory: string | null;
  sow_inventory_is_estimate: boolean;
  opening_weaner_inventory: number | null;
  closing_weaner_inventory: number | null;
  total_feed_kg: string | null;
  weeks_recorded: number;
}

export interface SemenInputs {
  doses_ordered: number;
  doses_used: number;
  semen_cost: string | null;
  currency: string;
}

export interface FinancialInputs {
  piglet_sales_revenue: string | null;
  sow_sales_revenue: string | null;
  other_revenue: string | null;
  expenses_by_category: Record<string, string>;
  piglets_sold: number | null;
  feed_cost: string | null;
  feed_kg: string | null;
  feed_usage_cost: string | null;
  currency: string;
}

const sumDecimals = (values: Prisma.Decimal[]) =>
  values.reduce((acc, v) => acc.add(v), new Prisma.Decimal(0));

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly intelligence: IntelligenceClient,
    private readonly benchmarks: BenchmarksService,
  ) {}

  async kpis(farmId: bigint, period: PeriodQuery) {
    const [production, semen, benchmarks] = await Promise.all([
      this.productionInputs(farmId, period),
      this.semenInputs(farmId, period),
      this.benchmarks.forFarm(farmId, period),
    ]);
    const res = await this.intelligence.run<
      WorkerResponse & { kpis: unknown[]; issues: unknown[] }
    >({
      command: 'kpis',
      production,
      semen,
      benchmarks: benchmarks.worker,
    });
    return {
      period,
      formulaVersion: res.formula_version,
      inputs: { ...production, semen },
      kpis: res.kpis,
      issues: res.issues,
      benchmarks: benchmarks.rows,
    };
  }

  /** Rule-based recommendations from production, semen and financial KPIs vs stored benchmarks. */
  async recommendations(farmId: bigint, period: PeriodQuery) {
    const [production, semen, financial, benchmarks] = await Promise.all([
      this.productionInputs(farmId, period),
      this.semenInputs(farmId, period),
      this.financialInputs(farmId, period),
      this.benchmarks.forFarm(farmId, period),
    ]);
    const res = await this.intelligence.run<
      WorkerResponse & {
        recommendations: unknown[];
        kpis: unknown[];
        issues: unknown[];
      }
    >({
      command: 'recommend',
      production,
      semen,
      financial,
      benchmarks: benchmarks.worker,
    });
    return {
      period,
      formulaVersion: res.formula_version,
      recommendations: res.recommendations,
      kpis: res.kpis,
      issues: res.issues,
      benchmarks: benchmarks.rows,
    };
  }

  async economics(farmId: bigint, period: PeriodQuery) {
    const financial = await this.financialInputs(farmId, period);
    const res = await this.intelligence.run<
      WorkerResponse & { kpis: unknown[]; issues: unknown[] }
    >({
      command: 'economics',
      financial,
    });
    return {
      period,
      formulaVersion: res.formula_version,
      inputs: financial,
      kpis: res.kpis,
      issues: res.issues,
    };
  }

  /** Forecast from every recorded week of the farm; the worker picks the model by backtest. */
  async forecast(farmId: bigint, q: ForecastQuery) {
    const rows = await this.prisma.weeklyProduction.findMany({
      where: { farmId },
      orderBy: { weekStart: 'asc' },
      select: {
        weekStart: true,
        inseminations: true,
        farrowings: true,
        pigletsBorn: true,
        pigletsWeaned: true,
        pigletsSold: true,
      },
    });
    const res = await this.intelligence.run<
      WorkerResponse & { forecast: Record<string, unknown> }
    >({
      command: 'forecast',
      target: q.target,
      horizon: q.horizon,
      weeks: rows.map((r) => ({
        week_start: toIsoDate(r.weekStart),
        inseminations: r.inseminations,
        farrowings: r.farrowings,
        piglets_born: r.pigletsBorn,
        piglets_weaned: r.pigletsWeaned,
        piglets_sold: r.pigletsSold,
      })),
    });
    return { formulaVersion: res.formula_version, ...res.forecast };
  }

  async simulate(farmId: bigint, dto: SimulationDto) {
    const period = { from: dto.from, to: dto.to };
    const financial = await this.financialInputs(farmId, period);
    const scenario =
      dto.scenario.type === 'feed_price_change'
        ? { type: dto.scenario.type, change_pct: dto.scenario.changePct }
        : {
            type: dto.scenario.type,
            change_per_piglet: dto.scenario.changePerPiglet,
          };
    const res = await this.intelligence.run<
      WorkerResponse & { scenario: unknown }
    >({
      command: 'simulate',
      financial,
      scenario,
    });
    return {
      period,
      formulaVersion: res.formula_version,
      inputs: financial,
      scenario: res.scenario,
    };
  }

  private async productionInputs(
    farmId: bigint,
    { from, to }: PeriodQuery,
  ): Promise<ProductionInputs> {
    const range = { gte: fromIsoDate(from), lte: fromIsoDate(to) };
    const where = { farmId, weekStart: range };
    const [agg, farm, first, last, feed] = await Promise.all([
      this.prisma.weeklyProduction.aggregate({
        where,
        _count: { _all: true, sowInventory: true },
        _avg: { sowInventory: true },
        _sum: {
          farrowings: true,
          inseminations: true,
          pigletsBorn: true,
          deadPiglets0To8: true,
          pigletsWeaned: true,
          deadWeaners9To35: true,
          pigletsSold: true,
          deadSows: true,
          culledSowsSold: true,
        },
      }),
      this.prisma.farm.findUniqueOrThrow({
        where: { id: farmId },
        select: { sowCapacity: true },
      }),
      this.prisma.weeklyProduction.findFirst({
        where,
        orderBy: { weekStart: 'asc' },
      }),
      this.prisma.weeklyProduction.findFirst({
        where,
        orderBy: { weekStart: 'desc' },
      }),
      this.prisma.feedUsage.aggregate({
        where: { farmId, periodStart: range },
        _sum: { quantityKg: true },
        _count: { _all: true },
      }),
    ]);
    const weeks = agg._count._all;
    const s = agg._sum;
    const sum = (v: number | null) => (weeks === 0 ? null : (v ?? 0));

    // Prefer recorded average sow inventory; fall back to farm capacity, flagged as an estimate.
    const recordedAvg =
      agg._count.sowInventory > 0 ? agg._avg.sowInventory : null;
    const average = recordedAvg ?? farm.sowCapacity;

    return {
      farrowings: sum(s.farrowings),
      inseminations: sum(s.inseminations),
      piglets_born: sum(s.pigletsBorn),
      dead_piglets_0_8: sum(s.deadPiglets0To8),
      piglets_weaned: sum(s.pigletsWeaned),
      dead_weaners_9_35: sum(s.deadWeaners9To35),
      piglets_sold: sum(s.pigletsSold),
      dead_sows: sum(s.deadSows),
      culled_sows_sold: sum(s.culledSowsSold),
      average_sow_inventory: average === null ? null : average.toFixed(2),
      sow_inventory_is_estimate: recordedAvg === null,
      opening_weaner_inventory: first?.openingWeanerInventory ?? null,
      closing_weaner_inventory: last?.closingWeanerInventory ?? null,
      // Whole-farm feed (all animal groups): used for "allocated feed per piglet sold", never FCR.
      total_feed_kg:
        feed._count._all > 0
          ? (feed._sum.quantityKg?.toFixed(3) ?? null)
          : null,
      weeks_recorded: weeks,
    };
  }

  /** Semen rows with week_start in the period. No rows → null (unknown), not zero. */
  private async semenInputs(
    farmId: bigint,
    { from, to }: PeriodQuery,
  ): Promise<SemenInputs | null> {
    const where = {
      farmId,
      weekStart: { gte: fromIsoDate(from), lte: fromIsoDate(to) },
    };
    const [farm, agg, costed] = await Promise.all([
      this.prisma.farm.findUniqueOrThrow({
        where: { id: farmId },
        select: { currency: true },
      }),
      this.prisma.semenUsage.aggregate({
        where,
        _sum: { dosesOrdered: true, dosesUsed: true },
        _count: { _all: true },
      }),
      this.prisma.semenUsage.findMany({
        where: { ...where, totalAmount: { not: null } },
        select: { totalAmount: true, currency: true },
      }),
    ]);
    if (agg._count._all === 0) return null;
    assertSingleCurrency(
      farm.currency,
      costed.map((c) => c.currency),
    );
    return {
      doses_ordered: agg._sum.dosesOrdered ?? 0,
      doses_used: agg._sum.dosesUsed ?? 0,
      semen_cost: costed.length
        ? sumDecimals(costed.map((c) => c.totalAmount!)).toFixed(2)
        : null,
      currency: farm.currency,
    };
  }

  private async financialInputs(
    farmId: bigint,
    { from, to }: PeriodQuery,
  ): Promise<FinancialInputs> {
    const range = { gte: fromIsoDate(from), lte: fromIsoDate(to) };
    const [farm, expenses, sales, costedFeed] = await Promise.all([
      this.prisma.farm.findUniqueOrThrow({
        where: { id: farmId },
        select: { currency: true },
      }),
      this.prisma.expense.findMany({
        where: { farmId, periodStart: range },
        select: {
          amount: true,
          currency: true,
          category: { select: { code: true } },
        },
      }),
      this.prisma.sale.findMany({
        where: {
          farmId,
          OR: [{ saleDate: range }, { saleDate: null, periodStart: range }],
        },
        select: {
          category: true,
          quantity: true,
          totalAmount: true,
          currency: true,
        },
      }),
      // Only feed rows that carry a cost: quantity and cost then cover the same scope (Kpi_definition.md).
      this.prisma.feedUsage.findMany({
        where: { farmId, periodStart: range, totalCost: { not: null } },
        select: { quantityKg: true, totalCost: true, currency: true },
      }),
    ]);

    assertSingleCurrency(farm.currency, [
      ...expenses.map((e) => e.currency),
      ...sales.map((x) => x.currency),
      ...costedFeed.map((f) => f.currency),
    ]);

    const byCategory: Record<string, Prisma.Decimal> = {};
    for (const e of expenses) {
      const code = e.category.code;
      byCategory[code] = byCategory[code]
        ? byCategory[code].add(e.amount)
        : e.amount;
    }

    // With no sales recorded in the period, revenue is unknown (null), not zero.
    const hasSales = sales.length > 0;
    const revenue = (cat: 'piglet' | 'sow' | 'other') =>
      hasSales
        ? sumDecimals(
            sales.filter((x) => x.category === cat).map((x) => x.totalAmount),
          ).toFixed(2)
        : null;
    const pigletSales = sales.filter((x) => x.category === 'piglet');

    return {
      piglet_sales_revenue: revenue('piglet'),
      sow_sales_revenue: revenue('sow'),
      other_revenue: revenue('other'),
      expenses_by_category: Object.fromEntries(
        Object.entries(byCategory).map(([k, v]) => [k, v.toFixed(2)]),
      ),
      piglets_sold: pigletSales.length
        ? pigletSales.reduce((n, x) => n + x.quantity, 0)
        : null,
      feed_cost: byCategory['feed']?.toFixed(2) ?? null,
      feed_kg: costedFeed.length
        ? sumDecimals(costedFeed.map((f) => f.quantityKg)).toFixed(3)
        : null,
      feed_usage_cost: costedFeed.length
        ? sumDecimals(costedFeed.map((f) => f.totalCost!)).toFixed(2)
        : null,
      currency: farm.currency,
    };
  }
}

function assertSingleCurrency(
  farmCurrency: string,
  currencies: Array<string | null>,
): void {
  const set = new Set(currencies.filter((c): c is string => c !== null));
  if (set.size > 1 || (set.size === 1 && !set.has(farmCurrency))) {
    throw new UnprocessableEntityException(
      `Records use several currencies (${[...set].join(', ')}); conversion is not supported yet`,
    );
  }
}
