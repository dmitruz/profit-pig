import { Injectable, NotFoundException } from '@nestjs/common';
import { fromIsoDate, toIsoDate } from '../common/schemas.js';
import { Prisma, type SemenUsage } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CreateSemenDto,
  ListSemenQuery,
  UpdateSemenDto,
} from './semen.schemas.js';

@Injectable()
export class SemenService {
  constructor(private readonly prisma: PrismaService) {}

  async list(farmId: bigint, q: ListSemenQuery) {
    const rows = await this.prisma.semenUsage.findMany({
      where: {
        farmId,
        weekStart: {
          ...(q.from ? { gte: fromIsoDate(q.from) } : {}),
          ...(q.to ? { lte: fromIsoDate(q.to) } : {}),
        },
      },
      orderBy: [{ weekStart: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toView);
  }

  async create(farmId: bigint, dto: CreateSemenDto) {
    const farm = await this.prisma.farm.findUniqueOrThrow({
      where: { id: farmId },
      select: { currency: true },
    });
    const hasMoney = !!(dto.pricePerDose || dto.totalAmount);
    const row = await this.prisma.semenUsage.create({
      data: {
        farmId,
        weekStart: fromIsoDate(dto.weekStart),
        semenType: dto.semenType ?? null,
        supplier: dto.supplier ?? null,
        dosesOrdered: dto.dosesOrdered,
        dosesUsed: dto.dosesUsed,
        pricePerDose: dto.pricePerDose ?? null,
        totalAmount: dto.totalAmount ?? null,
        currency: hasMoney
          ? (dto.currency ?? farm.currency)
          : (dto.currency ?? null),
      },
    });
    return toView(row);
  }

  async update(farmId: bigint, id: bigint, dto: UpdateSemenDto) {
    const existing = await this.prisma.semenUsage.findFirst({
      where: { id, farmId },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException('Semen usage not found');
    const row = await this.prisma.semenUsage.update({
      where: { id },
      data: {
        ...(dto.weekStart ? { weekStart: fromIsoDate(dto.weekStart) } : {}),
        ...(dto.semenType !== undefined ? { semenType: dto.semenType } : {}),
        ...(dto.supplier !== undefined ? { supplier: dto.supplier } : {}),
        ...(dto.dosesOrdered !== undefined
          ? { dosesOrdered: dto.dosesOrdered }
          : {}),
        ...(dto.dosesUsed !== undefined ? { dosesUsed: dto.dosesUsed } : {}),
        ...(dto.pricePerDose !== undefined
          ? { pricePerDose: dto.pricePerDose }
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
    const { count } = await this.prisma.semenUsage.deleteMany({
      where: { id, farmId },
    });
    if (count === 0) throw new NotFoundException('Semen usage not found');
  }
}

function toView(r: SemenUsage) {
  const warnings: string[] = [];
  if (r.pricePerDose && r.totalAmount) {
    const expected = r.pricePerDose.mul(r.dosesOrdered);
    if (r.totalAmount.sub(expected).abs().gt(new Prisma.Decimal('0.01'))) {
      warnings.push(
        `dosesOrdered × pricePerDose = ${expected.toFixed(2)}, totalAmount = ${r.totalAmount.toFixed(2)}`,
      );
    }
  }
  return {
    id: r.id.toString(),
    weekStart: toIsoDate(r.weekStart),
    semenType: r.semenType,
    supplier: r.supplier,
    dosesOrdered: r.dosesOrdered,
    dosesUsed: r.dosesUsed,
    dosesWasted: r.dosesOrdered - r.dosesUsed,
    pricePerDose: r.pricePerDose?.toFixed(2) ?? null,
    totalAmount: r.totalAmount?.toFixed(2) ?? null,
    currency: r.currency,
    sourceImportId: r.sourceImportId?.toString() ?? null,
    warnings,
  };
}
