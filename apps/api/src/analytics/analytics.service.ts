import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { fromIsoDate } from '../common/schemas.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { PeriodQuery, SimulationDto } from './analytics.schemas.js';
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
  weeks_recorded: number;
}

export interface FinancialInputs {
  piglet_sales_revenue: string | null;
  sow_sales_revenue: string | null;
  other_revenue: string | null;
  expenses_by_category: Record<string, string>;
  piglets_sold: number | null;
  feed_cost: string | null;
  currency: string;
}

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly intelligence: IntelligenceClient,
  ) {}

  async kpis(farmId: bigint, period: PeriodQuery) {
    const production = await this.productionInputs(farmId, period);
    const res = await this.intelligence.run<
      WorkerResponse & { kpis: unknown[]; issues: unknown[] }
    >({
      command: 'kpis',
      production,
    });
    return {
      period,
      formulaVersion: res.formula_version,
      inputs: production,
      kpis: res.kpis,
      issues: res.issues,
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
    const where = {
      farmId,
      weekStart: { gte: fromIsoDate(from), lte: fromIsoDate(to) },
    };
    const [agg, farm, first, last] = await Promise.all([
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
      weeks_recorded: weeks,
    };
  }

  private async financialInputs(
    farmId: bigint,
    { from, to }: PeriodQuery,
  ): Promise<FinancialInputs> {
    const range = { gte: fromIsoDate(from), lte: fromIsoDate(to) };
    const [farm, expenses, sales] = await Promise.all([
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
    ]);

    const currencies = new Set([
      ...expenses.map((e) => e.currency),
      ...sales.map((x) => x.currency),
    ]);
    if (
      currencies.size > 1 ||
      (currencies.size === 1 && !currencies.has(farm.currency))
    ) {
      throw new UnprocessableEntityException(
        `Records use several currencies (${[...currencies].join(', ')}); conversion is not supported yet`,
      );
    }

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
        ? sales
            .filter((x) => x.category === cat)
            .reduce((acc, x) => acc.add(x.totalAmount), new Prisma.Decimal(0))
            .toFixed(2)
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
      currency: farm.currency,
    };
  }
}
