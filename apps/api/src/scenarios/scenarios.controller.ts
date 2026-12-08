import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators.js';
import {
  CurrentFarm,
  FarmAccessGuard,
  FarmRoles,
  type FarmContext,
} from '../farms/farm-access.guard.js';
import {
  CreateScenarioSchema,
  ScenarioParamsSchema,
  type CreateScenarioDto,
  type ScenarioParams,
} from './scenarios.schemas.js';
import { ScenariosService } from './scenarios.service.js';

@Controller('farms/:farmId/scenarios')
@UseGuards(FarmAccessGuard)
export class ScenariosController {
  constructor(private readonly scenarios: ScenariosService) {}

  @Get()
  list(@CurrentFarm() farm: FarmContext) {
    return this.scenarios.list(farm.farmId);
  }

  @Get(':scenarioId')
  get(
    @CurrentFarm() farm: FarmContext,
    @Param({ schema: ScenarioParamsSchema }) p: ScenarioParams,
  ) {
    return this.scenarios.get(farm.farmId, p.scenarioId);
  }

  /** Analysts may save scenarios too: they change no farm data. */
  @Post()
  @FarmRoles('owner', 'manager', 'analyst')
  create(
    @CurrentFarm() farm: FarmContext,
    @CurrentUser() user: AuthUser,
    @Body({ schema: CreateScenarioSchema }) dto: CreateScenarioDto,
  ) {
    return this.scenarios.create(farm.farmId, user.id, dto);
  }

  @Delete(':scenarioId')
  @HttpCode(204)
  remove(
    @CurrentFarm() farm: FarmContext,
    @CurrentUser() user: AuthUser,
    @Param({ schema: ScenarioParamsSchema }) p: ScenarioParams,
  ) {
    return this.scenarios.remove(farm, user.id, p.scenarioId);
  }
}
