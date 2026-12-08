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
  CreateFeedSchema,
  FeedIdParamsSchema,
  ListFeedQuerySchema,
  UpdateFeedSchema,
  type CreateFeedDto,
  type FeedIdParams,
  type ListFeedQuery,
  type UpdateFeedDto,
} from './feed.schemas.js';
import { FeedService } from './feed.service.js';

@Controller('farms/:farmId/feed-usage')
@UseGuards(FarmAccessGuard)
export class FeedController {
  constructor(private readonly service: FeedService) {}

  @Get()
  list(
    @CurrentFarm() farm: FarmContext,
    @Query({ schema: ListFeedQuerySchema }) q: ListFeedQuery,
  ) {
    return this.service.list(farm.farmId, q);
  }

  @Post()
  @FarmRoles(...WRITE_ROLES)
  create(
    @CurrentFarm() farm: FarmContext,
    @Body({ schema: CreateFeedSchema }) dto: CreateFeedDto,
  ) {
    return this.service.create(farm.farmId, dto);
  }

  @Patch(':feedUsageId')
  @FarmRoles(...WRITE_ROLES)
  update(
    @CurrentFarm() farm: FarmContext,
    @Param({ schema: FeedIdParamsSchema }) p: FeedIdParams,
    @Body({ schema: UpdateFeedSchema }) dto: UpdateFeedDto,
  ) {
    return this.service.update(farm.farmId, p.feedUsageId, dto);
  }

  @Delete(':feedUsageId')
  @FarmRoles(...WRITE_ROLES)
  @HttpCode(204)
  remove(
    @CurrentFarm() farm: FarmContext,
    @Param({ schema: FeedIdParamsSchema }) p: FeedIdParams,
  ) {
    return this.service.remove(farm.farmId, p.feedUsageId);
  }
}
