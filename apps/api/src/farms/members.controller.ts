import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators.js';
import {
  CurrentFarm,
  FarmAccessGuard,
  FarmRoles,
  type FarmContext,
} from './farm-access.guard.js';
import {
  AddMemberSchema,
  MemberParamsSchema,
  UpdateMemberSchema,
  type AddMemberDto,
  type MemberParams,
  type UpdateMemberDto,
} from './members.schemas.js';
import { MembersService } from './members.service.js';

@Controller('farms/:farmId/members')
@UseGuards(FarmAccessGuard)
export class MembersController {
  constructor(private readonly members: MembersService) {}

  @Get()
  list(@CurrentFarm() farm: FarmContext) {
    return this.members.list(farm.farmId);
  }

  @Post()
  @FarmRoles('owner')
  add(
    @CurrentFarm() farm: FarmContext,
    @Body({ schema: AddMemberSchema }) dto: AddMemberDto,
  ) {
    return this.members.add(farm.farmId, dto);
  }

  @Patch(':userId')
  @FarmRoles('owner')
  update(
    @CurrentFarm() farm: FarmContext,
    @CurrentUser() user: AuthUser,
    @Param({ schema: MemberParamsSchema }) p: MemberParams,
    @Body({ schema: UpdateMemberSchema }) dto: UpdateMemberDto,
  ) {
    return this.members.updateRole(farm, user.id, p.userId, dto);
  }

  @Delete(':userId')
  @HttpCode(204)
  remove(
    @CurrentFarm() farm: FarmContext,
    @CurrentUser() user: AuthUser,
    @Param({ schema: MemberParamsSchema }) p: MemberParams,
  ) {
    return this.members.remove(farm, user.id, p.userId);
  }
}
