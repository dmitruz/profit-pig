import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Put,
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
  ListWeeksQuerySchema,
  UpsertWeekSchema,
  WeekParamsSchema,
  type ListWeeksQuery,
  type UpsertWeekDto,
  type WeekParams,
} from './production.schemas.js';
import { ProductionService } from './production.service.js';

@Controller('farms/:farmId/production/weekly')
@UseGuards(FarmAccessGuard)
export class ProductionController {
  constructor(private readonly production: ProductionService) {}

  @Get()
  list(
    @CurrentFarm() farm: FarmContext,
    @Query({ schema: ListWeeksQuerySchema }) q: ListWeeksQuery,
  ) {
    return this.production.list(farm.farmId, q);
  }

  @Put(':isoYear/:isoWeek')
  @FarmRoles(...WRITE_ROLES)
  upsert(
    @CurrentFarm() farm: FarmContext,
    @Param({ schema: WeekParamsSchema }) params: WeekParams,
    @Body({ schema: UpsertWeekSchema }) dto: UpsertWeekDto,
  ) {
    return this.production.upsert(farm.farmId, params, dto);
  }

  @Delete(':isoYear/:isoWeek')
  @FarmRoles(...WRITE_ROLES)
  @HttpCode(204)
  remove(
    @CurrentFarm() farm: FarmContext,
    @Param({ schema: WeekParamsSchema }) params: WeekParams,
  ) {
    return this.production.remove(farm.farmId, params);
  }
}
