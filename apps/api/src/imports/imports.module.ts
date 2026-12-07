import { Module } from '@nestjs/common';
import { AnalyticsModule } from '../analytics/analytics.module.js';
import { FarmsModule } from '../farms/farms.module.js';
import { ImportsController } from './imports.controller.js';
import { ImportsService } from './imports.service.js';

@Module({
  imports: [FarmsModule, AnalyticsModule],
  controllers: [ImportsController],
  providers: [ImportsService],
})
export class ImportsModule {}
