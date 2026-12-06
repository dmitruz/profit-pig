import { Injectable, NotFoundException } from '@nestjs/common';
import type { Farm, FarmRole } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateFarmDto } from './farms.schemas.js';

export interface FarmView {
  id: string;
  name: string;
  countryCode: string | null;
  currency: string;
  sowCapacity: number | null;
  boarCount: number | null;
  farmType: string;
  role: FarmRole;
  createdAt: string;
}

@Injectable()
export class FarmsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Creates the farm and the creator's owner access row in one transaction. */
  async create(userId: bigint, dto: CreateFarmDto): Promise<FarmView> {
    const farm = await this.prisma.farm.create({
      data: {
        ...dto,
        ownerId: userId,
        access: { create: { userId, role: 'owner' } },
      },
    });
    return toView(farm, 'owner');
  }

  async listForUser(userId: bigint): Promise<FarmView[]> {
    const rows = await this.prisma.userFarmAccess.findMany({
      where: { userId },
      include: { farm: true },
      orderBy: { farm: { name: 'asc' } },
    });
    return rows.map((r) => toView(r.farm, r.role));
  }

  async get(farmId: bigint, role: FarmRole): Promise<FarmView> {
    const farm = await this.prisma.farm.findUnique({ where: { id: farmId } });
    if (!farm) throw new NotFoundException('Farm not found');
    return toView(farm, role);
  }
}

function toView(f: Farm, role: FarmRole): FarmView {
  return {
    id: f.id.toString(),
    name: f.name,
    countryCode: f.countryCode,
    currency: f.currency,
    sowCapacity: f.sowCapacity,
    boarCount: f.boarCount,
    farmType: f.farmType,
    role,
    createdAt: f.createdAt.toISOString(),
  };
}
