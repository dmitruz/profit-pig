import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isoWeekStart, isoWeeksInYear } from '../common/iso-week.js';
import { toIsoDate } from '../common/schemas.js';
import type { WeeklyProduction } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  ListWeeksQuery,
  UpsertWeekDto,
  WeekParams,
} from './production.schemas.js';

export type WeekView = Omit<
  WeeklyProduction,
  'id' | 'farmId' | 'sourceImportId' | 'weekStart' | 'createdAt' | 'updatedAt'
> & {
  id: string;
  weekStart: string;
  sourceImportId: string | null;
  updatedAt: string;
};

@Injectable()
export class ProductionService {
  constructor(private readonly prisma: PrismaService) {}

  async list(farmId: bigint, q: ListWeeksQuery): Promise<WeekView[]> {
    const rows = await this.prisma.weeklyProduction.findMany({
      where: { farmId, ...(q.year ? { isoYear: q.year } : {}) },
      orderBy: [{ isoYear: 'asc' }, { isoWeek: 'asc' }],
    });
    return rows.map(toView);
  }

  /** Idempotent: one row per farm + ISO week (UNIQUE farm_id, iso_year, iso_week). */
  async upsert(
    farmId: bigint,
    { isoYear, isoWeek }: WeekParams,
    dto: UpsertWeekDto,
  ): Promise<WeekView> {
    if (isoWeek > isoWeeksInYear(isoYear)) {
      throw new BadRequestException(
        `ISO year ${isoYear} has only ${isoWeeksInYear(isoYear)} weeks`,
      );
    }
    const row = await this.prisma.weeklyProduction.upsert({
      where: { farmId_isoYear_isoWeek: { farmId, isoYear, isoWeek } },
      create: {
        farmId,
        isoYear,
        isoWeek,
        weekStart: isoWeekStart(isoYear, isoWeek),
        ...dto,
      },
      update: { ...dto, sourceImportId: null }, // manual edit: no longer the imported value
    });
    return toView(row);
  }

  async remove(
    farmId: bigint,
    { isoYear, isoWeek }: WeekParams,
  ): Promise<void> {
    const { count } = await this.prisma.weeklyProduction.deleteMany({
      where: { farmId, isoYear, isoWeek },
    });
    if (count === 0) throw new NotFoundException('Week not found');
  }
}

function toView(r: WeeklyProduction): WeekView {
  const { farmId: _farmId, createdAt: _createdAt, ...rest } = r;
  return {
    ...rest,
    id: r.id.toString(),
    weekStart: toIsoDate(r.weekStart)!,
    sourceImportId: r.sourceImportId?.toString() ?? null,
    updatedAt: r.updatedAt.toISOString(),
  };
}
