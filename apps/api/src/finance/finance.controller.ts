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
  CreateExpenseSchema,
  ExpenseIdParamsSchema,
  ListExpensesQuerySchema,
  UpdateExpenseSchema,
  type CreateExpenseDto,
  type ExpenseIdParams,
  type ListExpensesQuery,
  type UpdateExpenseDto,
} from './finance.schemas.js';
import { FinanceService } from './finance.service.js';

@Controller('expense-categories')
export class ExpenseCategoriesController {
  constructor(private readonly finance: FinanceService) {}

  @Get()
  list() {
    return this.finance.listCategories();
  }
}

@Controller('farms/:farmId/expenses')
@UseGuards(FarmAccessGuard)
export class ExpensesController {
  constructor(private readonly finance: FinanceService) {}

  @Get()
  list(
    @CurrentFarm() farm: FarmContext,
    @Query({ schema: ListExpensesQuerySchema }) q: ListExpensesQuery,
  ) {
    return this.finance.list(farm.farmId, q);
  }

  @Post()
  @FarmRoles(...WRITE_ROLES)
  create(
    @CurrentFarm() farm: FarmContext,
    @Body({ schema: CreateExpenseSchema }) dto: CreateExpenseDto,
  ) {
    return this.finance.create(farm.farmId, dto);
  }

  @Patch(':expenseId')
  @FarmRoles(...WRITE_ROLES)
  update(
    @CurrentFarm() farm: FarmContext,
    @Param({ schema: ExpenseIdParamsSchema }) p: ExpenseIdParams,
    @Body({ schema: UpdateExpenseSchema }) dto: UpdateExpenseDto,
  ) {
    return this.finance.update(farm.farmId, p.expenseId, dto);
  }

  @Delete(':expenseId')
  @FarmRoles(...WRITE_ROLES)
  @HttpCode(204)
  remove(
    @CurrentFarm() farm: FarmContext,
    @Param({ schema: ExpenseIdParamsSchema }) p: ExpenseIdParams,
  ) {
    return this.finance.remove(farm.farmId, p.expenseId);
  }
}
