import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  CurrentFarm,
  FarmAccessGuard,
  type FarmContext,
} from '../farms/farm-access.guard.js';
import {
  PeriodQuerySchema,
  SimulationSchema,
  type PeriodQuery,
  type SimulationDto,
} from './analytics.schemas.js';
import { AnalyticsService } from './analytics.service.js';

@Controller('farms/:farmId')
@UseGuards(FarmAccessGuard)
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  /** Production KPIs + reconciliation warnings for weeks starting within [from, to]. */
  @Get('kpis')
  kpis(
    @CurrentFarm() farm: FarmContext,
    @Query({ schema: PeriodQuerySchema }) q: PeriodQuery,
  ) {
    return this.analytics.kpis(farm.farmId, q);
  }

  /** Financial KPIs from recorded expenses and sales in [from, to]. */
  @Get('economics')
  economics(
    @CurrentFarm() farm: FarmContext,
    @Query({ schema: PeriodQuerySchema }) q: PeriodQuery,
  ) {
    return this.analytics.economics(farm.farmId, q);
  }

  /** Prioritised, rule-based recommendations with the KPI and range behind each one. */
  @Get('recommendations')
  recommendations(
    @CurrentFarm() farm: FarmContext,
    @Query({ schema: PeriodQuerySchema }) q: PeriodQuery,
  ) {
    return this.analytics.recommendations(farm.farmId, q);
  }

  /** What-if calculation against the period baseline. Not persisted (saved scenarios come later). */
  @Post('simulations')
  @HttpCode(200)
  simulate(
    @CurrentFarm() farm: FarmContext,
    @Body({ schema: SimulationSchema }) dto: SimulationDto,
  ) {
    return this.analytics.simulate(farm.farmId, dto);
  }
}
