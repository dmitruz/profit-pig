import { Module } from '@nestjs/common';
import { FarmsModule } from '../farms/farms.module.js';
import {
  ExpenseCategoriesController,
  ExpensesController,
} from './finance.controller.js';
import { FinanceService } from './finance.service.js';

@Module({
  imports: [FarmsModule],
  controllers: [ExpenseCategoriesController, ExpensesController],
  providers: [FinanceService],
  exports: [FinanceService],
})
export class FinanceModule {}
