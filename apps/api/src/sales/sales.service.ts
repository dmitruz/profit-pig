import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { fromIsoDate, toIsoDate } from '../common/schemas.js';
import { Prisma, type Sale } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CreateSaleDto,
  ListSalesQuery,
  UpdateSaleDto,
} from './sales.schemas.js';

export interface SaleView {
  id: string;
  category: Sale['category'];
  saleDate: string | null;
  periodStart: string | null;
  quantity: number;
  avgWeightKg: string | null;
  pricePerHead: string | null;
  totalAmount: string;
  currency: string;
  sourceImportId: string | null;
  /** Kpi_definition.md §6: quantity × price per head vs total. Warns only; the recorded total is kept. */
  warnings: string[];
}

const date = (s: string | null | undefined) => (s ? fromIsoDate(s) : null);

@Injectable()
export class SalesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(farmId: bigint, q: ListSalesQuery): Promise<SaleView[]> {
    const range = {
      ...(q.from ? { gte: fromIsoDate(q.from) } : {}),
      ...(q.to ? { lte: fromIsoDate(q.to) } : {}),
    };
    const rows = await this.prisma.sale.findMany({
      where: {
        farmId,
        ...(q.category ? { category: q.category } : {}),
        ...(q.from || q.to
          ? {
              OR: [{ saleDate: range }, { saleDate: null, periodStart: range }],
            }
          : {}),
      },
      orderBy: [{ saleDate: 'asc' }, { periodStart: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toView);
  }

  async create(farmId: bigint, dto: CreateSaleDto): Promise<SaleView> {
    const farm = await this.prisma.farm.findUniqueOrThrow({
      where: { id: farmId },
      select: { currency: true },
    });
    const row = await this.prisma.sale.create({
      data: {
        farmId,
        category: dto.category,
        saleDate: date(dto.saleDate),
        periodStart: date(dto.periodStart),
        quantity: dto.quantity,
        avgWeightKg: dto.avgWeightKg ?? null,
        pricePerHead: dto.pricePerHead ?? null,
        totalAmount: dto.totalAmount,
        currency: dto.currency ?? farm.currency,
      },
    });
    return toView(row);
  }

  async update(
    farmId: bigint,
    id: bigint,
    dto: UpdateSaleDto,
  ): Promise<SaleView> {
    const existing = await this.prisma.sale.findFirst({
      where: { id, farmId },
    });
    if (!existing) throw new NotFoundException('Sale not found');
    const saleDate =
      dto.saleDate !== undefined ? dto.saleDate : existing.saleDate;
    const periodStart =
      dto.periodStart !== undefined ? dto.periodStart : existing.periodStart;
    if (!saleDate && !periodStart)
      throw new BadRequestException(
        'Provide saleDate (preferred) or periodStart',
      );

    const row = await this.prisma.sale.update({
      where: { id },
      data: {
        ...(dto.category ? { category: dto.category } : {}),
        ...(dto.saleDate !== undefined ? { saleDate: date(dto.saleDate) } : {}),
        ...(dto.periodStart !== undefined
          ? { periodStart: date(dto.periodStart) }
          : {}),
        ...(dto.quantity !== undefined ? { quantity: dto.quantity } : {}),
        ...(dto.avgWeightKg !== undefined
          ? { avgWeightKg: dto.avgWeightKg }
          : {}),
        ...(dto.pricePerHead !== undefined
          ? { pricePerHead: dto.pricePerHead }
          : {}),
        ...(dto.totalAmount !== undefined
          ? { totalAmount: dto.totalAmount }
          : {}),
        ...(dto.currency ? { currency: dto.currency } : {}),
      },
    });
    return toView(row);
  }

  async remove(farmId: bigint, id: bigint): Promise<void> {
    const { count } = await this.prisma.sale.deleteMany({
      where: { id, farmId },
    });
    if (count === 0) throw new NotFoundException('Sale not found');
  }
}

function toView(r: Sale): SaleView {
  const warnings: string[] = [];
  if (r.pricePerHead !== null) {
    const expected = r.pricePerHead.mul(r.quantity);
    const diff = r.totalAmount.sub(expected);
    if (diff.abs().gt(new Prisma.Decimal('0.01'))) {
      warnings.push(
        `quantity × pricePerHead = ${expected.toFixed(2)}, totalAmount = ${r.totalAmount.toFixed(2)} (difference ${diff.toFixed(2)})`,
      );
    }
  }
  return {
    id: r.id.toString(),
    category: r.category,
    saleDate: toIsoDate(r.saleDate),
    periodStart: toIsoDate(r.periodStart),
    quantity: r.quantity,
    avgWeightKg: r.avgWeightKg?.toFixed(2) ?? null,
    pricePerHead: r.pricePerHead?.toFixed(2) ?? null,
    totalAmount: r.totalAmount.toFixed(2),
    currency: r.currency,
    sourceImportId: r.sourceImportId?.toString() ?? null,
    warnings,
  };
}
