import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators.js';
import {
  CurrentFarm,
  FarmAccessGuard,
  type FarmContext,
} from './farm-access.guard.js';
import { CreateFarmSchema, type CreateFarmDto } from './farms.schemas.js';
import { FarmsService } from './farms.service.js';

@Controller('farms')
export class FarmsController {
  constructor(private readonly farms: FarmsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.farms.listForUser(user.id);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body({ schema: CreateFarmSchema }) dto: CreateFarmDto,
  ) {
    return this.farms.create(user.id, dto);
  }

  @Get(':farmId')
  @UseGuards(FarmAccessGuard)
  get(@CurrentFarm() farm: FarmContext) {
    return this.farms.get(farm.farmId, farm.role);
  }
}
