import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { fromIsoDate, toIsoDate } from '../common/schemas.js';
import type { FeedUsage } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CreateFeedDto,
  ListFeedQuery,
  UpdateFeedDto,
} from './feed.schemas.js';

@Injectable()
export class FeedService {
  constructor(private readonly prisma: PrismaService) {}

  async list(farmId: bigint, q: ListFeedQuery) {
    const rows = await this.prisma.feedUsage.findMany({
      where: {
        farmId,
        ...(q.feedType ? { feedType: q.feedType } : {}),
        periodStart: {
          ...(q.from ? { gte: fromIsoDate(q.from) } : {}),
          ...(q.to ? { lte: fromIsoDate(q.to) } : {}),
        },
      },
      orderBy: [{ periodStart: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toView);
  }

  async create(farmId: bigint, dto: CreateFeedDto) {
    const farm = await this.prisma.farm.findUniqueOrThrow({
      where: { id: farmId },
      select: { currency: true },
    });
    const row = await this.prisma.feedUsage.create({
      data: {
        farmId,
        periodStart: fromIsoDate(dto.periodStart),
        periodEnd: fromIsoDate(dto.periodEnd),
        animalGroup: dto.animalGroup ?? null,
        feedType: dto.feedType,
        quantityKg: dto.quantityKg,
        totalCost: dto.totalCost ?? null,
        unitPricePerKg: dto.unitPricePerKg ?? null,
        currency:
          dto.totalCost || dto.unitPricePerKg
            ? (dto.currency ?? farm.currency)
            : (dto.currency ?? null),
      },
    });
    return toView(row);
  }

  async update(farmId: bigint, id: bigint, dto: UpdateFeedDto) {
    const existing = await this.prisma.feedUsage.findFirst({
      where: { id, farmId },
    });
    if (!existing) throw new NotFoundException('Feed usage not found');
    const start = dto.periodStart ?? toIsoDate(existing.periodStart)!;
    const end = dto.periodEnd ?? toIsoDate(existing.periodEnd)!;
    if (end < start)
      throw new BadRequestException('periodEnd must not be before periodStart');
    const row = await this.prisma.feedUsage.update({
      where: { id },
      data: {
        ...(dto.periodStart
          ? { periodStart: fromIsoDate(dto.periodStart) }
          : {}),
        ...(dto.periodEnd ? { periodEnd: fromIsoDate(dto.periodEnd) } : {}),
        ...(dto.animalGroup !== undefined
          ? { animalGroup: dto.animalGroup }
          : {}),
        ...(dto.feedType ? { feedType: dto.feedType } : {}),
        ...(dto.quantityKg !== undefined ? { quantityKg: dto.quantityKg } : {}),
        ...(dto.totalCost !== undefined ? { totalCost: dto.totalCost } : {}),
        ...(dto.unitPricePerKg !== undefined
          ? { unitPricePerKg: dto.unitPricePerKg }
          : {}),
        ...(dto.currency ? { currency: dto.currency } : {}),
      },
    });
    return toView(row);
  }

  async remove(farmId: bigint, id: bigint): Promise<void> {
    const { count } = await this.prisma.feedUsage.deleteMany({
      where: { id, farmId },
    });
    if (count === 0) throw new NotFoundException('Feed usage not found');
  }
}

function toView(r: FeedUsage) {
  return {
    id: r.id.toString(),
    periodStart: toIsoDate(r.periodStart),
    periodEnd: toIsoDate(r.periodEnd),
    animalGroup: r.animalGroup,
    feedType: r.feedType,
    quantityKg: r.quantityKg.toFixed(3),
    totalCost: r.totalCost?.toFixed(2) ?? null,
    unitPricePerKg: r.unitPricePerKg?.toFixed(4) ?? null,
    currency: r.currency,
    sourceImportId: r.sourceImportId?.toString() ?? null,
  };
}
