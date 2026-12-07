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
  CreateSaleSchema,
  ListSalesQuerySchema,
  SaleIdParamsSchema,
  UpdateSaleSchema,
  type CreateSaleDto,
  type ListSalesQuery,
  type SaleIdParams,
  type UpdateSaleDto,
} from './sales.schemas.js';
import { SalesService } from './sales.service.js';

@Controller('farms/:farmId/sales')
@UseGuards(FarmAccessGuard)
export class SalesController {
  constructor(private readonly sales: SalesService) {}

  @Get()
  list(
    @CurrentFarm() farm: FarmContext,
    @Query({ schema: ListSalesQuerySchema }) q: ListSalesQuery,
  ) {
    return this.sales.list(farm.farmId, q);
  }

  @Post()
  @FarmRoles(...WRITE_ROLES)
  create(
    @CurrentFarm() farm: FarmContext,
    @Body({ schema: CreateSaleSchema }) dto: CreateSaleDto,
  ) {
    return this.sales.create(farm.farmId, dto);
  }

  @Patch(':saleId')
  @FarmRoles(...WRITE_ROLES)
  update(
    @CurrentFarm() farm: FarmContext,
    @Param({ schema: SaleIdParamsSchema }) p: SaleIdParams,
    @Body({ schema: UpdateSaleSchema }) dto: UpdateSaleDto,
  ) {
    return this.sales.update(farm.farmId, p.saleId, dto);
  }

  @Delete(':saleId')
  @FarmRoles(...WRITE_ROLES)
  @HttpCode(204)
  remove(
    @CurrentFarm() farm: FarmContext,
    @Param({ schema: SaleIdParamsSchema }) p: SaleIdParams,
  ) {
    return this.sales.remove(farm.farmId, p.saleId);
  }
}
