import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FarmRole } from '../generated/prisma/client.js';
import type { AuthUser } from '../auth/auth.decorators.js';
import { parseId } from '../common/bigint.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const FARM_ROLES = 'farmRoles';
/** Restricts a farm-scoped route to the given roles. Without it, any role with access may read. */
export const FarmRoles = (...roles: FarmRole[]) =>
  SetMetadata(FARM_ROLES, roles);

export interface FarmContext {
  farmId: bigint;
  role: FarmRole;
}

/**
 * Tenant isolation (Architecture.md §8, Schema.md §5): the client-provided :farmId is never trusted.
 * Access is checked against user_farm_access on every request. Farms the user cannot access
 * return 404, so their existence is not revealed.
 */
@Injectable()
export class FarmAccessGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<{
      user: AuthUser;
      params: Record<string, string>;
      farm?: FarmContext;
    }>();
    const farmId = parseId(req.params['farmId'] ?? '');
    if (farmId === null) throw new NotFoundException('Farm not found');

    const access = await this.prisma.userFarmAccess.findUnique({
      where: { farmId_userId: { farmId, userId: req.user.id } },
      select: { role: true },
    });
    if (!access) throw new NotFoundException('Farm not found');

    const allowed = this.reflector.getAllAndOverride<FarmRole[] | undefined>(
      FARM_ROLES,
      [ctx.getHandler(), ctx.getClass()],
    );
    if (allowed && !allowed.includes(access.role))
      throw new ForbiddenException('Insufficient farm role');

    req.farm = { farmId, role: access.role };
    return true;
  }
}

/** Injects the FarmContext resolved by FarmAccessGuard. */
export const CurrentFarm = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): FarmContext => {
    return ctx.switchToHttp().getRequest<{ farm: FarmContext }>().farm;
  },
);

/** Roles that may change farm data. Analysts and viewers are read-only. */
export const WRITE_ROLES: FarmRole[] = ['owner', 'manager'];
