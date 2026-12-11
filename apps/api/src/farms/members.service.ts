import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { FarmRole } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { FarmContext } from './farm-access.guard.js';
import type { AddMemberDto, UpdateMemberDto } from './members.schemas.js';

export interface MemberView {
  userId: string;
  email: string;
  name: string;
  role: FarmRole;
  addedAt: string;
}

@Injectable()
export class MembersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(farmId: bigint): Promise<MemberView[]> {
    const rows = await this.prisma.userFarmAccess.findMany({
      where: { farmId },
      include: { user: { select: { email: true, name: true } } },
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map(toView);
  }

  /** Adds an already registered user directly. People without an account get an invitation (invitations module). */
  async add(farmId: bigint, dto: AddMemberDto): Promise<MemberView> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true },
    });
    if (!user)
      throw new NotFoundException('No registered user with this email');
    const existing = await this.prisma.userFarmAccess.findUnique({
      where: { farmId_userId: { farmId, userId: user.id } },
    });
    if (existing)
      throw new ConflictException('User is already a member of this farm');
    const row = await this.prisma.userFarmAccess.create({
      data: { farmId, userId: user.id, role: dto.role },
      include: { user: { select: { email: true, name: true } } },
    });
    return toView(row);
  }

  async updateRole(
    farm: FarmContext,
    actorId: bigint,
    userId: bigint,
    dto: UpdateMemberDto,
  ): Promise<MemberView> {
    await this.assertNotOwner(
      farm.farmId,
      userId,
      'The owner role cannot be changed',
    );
    if (userId === actorId)
      throw new ForbiddenException('You cannot change your own role');
    const where = { farmId_userId: { farmId: farm.farmId, userId } };
    if (!(await this.prisma.userFarmAccess.findUnique({ where })))
      throw new NotFoundException('Member not found');
    const row = await this.prisma.userFarmAccess.update({
      where,
      data: { role: dto.role },
      include: { user: { select: { email: true, name: true } } },
    });
    return toView(row);
  }

  /** Owner removes anyone except themselves; any other member may leave the farm. */
  async remove(
    farm: FarmContext,
    actorId: bigint,
    userId: bigint,
  ): Promise<void> {
    if (farm.role !== 'owner' && userId !== actorId)
      throw new ForbiddenException('Only the owner can remove members');
    await this.assertNotOwner(
      farm.farmId,
      userId,
      'The owner cannot be removed',
    );
    const { count } = await this.prisma.userFarmAccess.deleteMany({
      where: { farmId: farm.farmId, userId },
    });
    if (count === 0) throw new NotFoundException('Member not found');
  }

  private async assertNotOwner(
    farmId: bigint,
    userId: bigint,
    message: string,
  ): Promise<void> {
    const farm = await this.prisma.farm.findUniqueOrThrow({
      where: { id: farmId },
      select: { ownerId: true },
    });
    if (farm.ownerId === userId) throw new ForbiddenException(message);
  }
}

function toView(r: {
  userId: bigint;
  role: FarmRole;
  createdAt: Date;
  user: { email: string; name: string };
}): MemberView {
  return {
    userId: r.userId.toString(),
    email: r.user.email,
    name: r.user.name,
    role: r.role,
    addedAt: r.createdAt.toISOString(),
  };
}
