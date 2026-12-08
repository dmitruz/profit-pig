import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  CurrentFarm,
  FarmAccessGuard,
  FarmRoles,
  WRITE_ROLES,
  type FarmContext,
} from '../farms/farm-access.guard.js';
import {
  CreateSemenSchema,
  SemenIdParamsSchema,
  ListSemenQuerySchema,
  UpdateSemenSchema,
  type CreateSemenDto,
  type SemenIdParams,
  type ListSemenQuery,
  type UpdateSemenDto,
} from './semen.schemas.js';
import { SemenService } from './semen.service.js';

@Controller('farms/:farmId/semen-usage')
@UseGuards(FarmAccessGuard)
export class SemenController {
  constructor(private readonly service: SemenService) {}

  @Get()
  list(
    @CurrentFarm() farm: FarmContext,
    @Query({ schema: ListSemenQuerySchema }) q: ListSemenQuery,
  ) {
    return this.service.list(farm.farmId, q);
  }

  @Post()
  @FarmRoles(...WRITE_ROLES)
  create(
    @CurrentFarm() farm: FarmContext,
    @Body({ schema: CreateSemenSchema }) dto: CreateSemenDto,
  ) {
    return this.service.create(farm.farmId, dto);
  }

  @Patch(':semenUsageId')
  @FarmRoles(...WRITE_ROLES)
  update(
    @CurrentFarm() farm: FarmContext,
    @Param({ schema: SemenIdParamsSchema }) p: SemenIdParams,
    @Body({ schema: UpdateSemenSchema }) dto: UpdateSemenDto,
  ) {
    return this.service.update(farm.farmId, p.semenUsageId, dto);
  }

  @Delete(':semenUsageId')
  @FarmRoles(...WRITE_ROLES)
  @HttpCode(204)
  remove(
    @CurrentFarm() farm: FarmContext,
    @Param({ schema: SemenIdParamsSchema }) p: SemenIdParams,
  ) {
    return this.service.remove(farm.farmId, p.semenUsageId);
  }
}
