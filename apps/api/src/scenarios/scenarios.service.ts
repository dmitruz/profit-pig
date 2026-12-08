import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AnalyticsService } from '../analytics/analytics.service.js';
import { fromIsoDate, toIsoDate } from '../common/schemas.js';
import type { FarmContext } from '../farms/farm-access.guard.js';
import type { Prisma, Scenario } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateScenarioDto } from './scenarios.schemas.js';

@Injectable()
export class ScenariosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly analytics: AnalyticsService,
  ) {}

  /** Calculates the scenario against the current baseline and stores inputs, baseline and result together. */
  async create(farmId: bigint, userId: bigint, dto: CreateScenarioDto) {
    const { name, ...simulation } = dto;
    const result = await this.analytics.simulate(farmId, simulation);
    const row = await this.prisma.scenario.create({
      data: {
        farmId,
        createdBy: userId,
        name,
        periodFrom: fromIsoDate(dto.from),
        periodTo: fromIsoDate(dto.to),
        inputParameters: dto.scenario as Prisma.InputJsonValue,
        baselineInputs: result.inputs as unknown as Prisma.InputJsonValue,
        resultSnapshot: result.scenario as Prisma.InputJsonValue,
        formulaVersion: String(result.formulaVersion ?? 'unknown'),
      },
    });
    return toView(row);
  }

  async list(farmId: bigint) {
    const rows = await this.prisma.scenario.findMany({
      where: { farmId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => toView(r, false));
  }

  async get(farmId: bigint, id: bigint) {
    const row = await this.prisma.scenario.findFirst({ where: { id, farmId } });
    if (!row) throw new NotFoundException('Scenario not found');
    return toView(row);
  }

  /** The creator, the owner or a manager may delete. */
  async remove(farm: FarmContext, userId: bigint, id: bigint): Promise<void> {
    const row = await this.prisma.scenario.findFirst({
      where: { id, farmId: farm.farmId },
      select: { createdBy: true },
    });
    if (!row) throw new NotFoundException('Scenario not found');
    if (
      row.createdBy !== userId &&
      farm.role !== 'owner' &&
      farm.role !== 'manager'
    ) {
      throw new ForbiddenException(
        'Only the creator, owner or a manager can delete this scenario',
      );
    }
    await this.prisma.scenario.delete({ where: { id } });
  }
}

function toView(r: Scenario, full = true) {
  return {
    id: r.id.toString(),
    name: r.name,
    period: { from: toIsoDate(r.periodFrom), to: toIsoDate(r.periodTo) },
    scenario: r.inputParameters,
    result: r.resultSnapshot,
    formulaVersion: r.formulaVersion,
    createdBy: r.createdBy.toString(),
    createdAt: r.createdAt.toISOString(),
    ...(full ? { baselineInputs: r.baselineInputs } : {}),
  };
}
