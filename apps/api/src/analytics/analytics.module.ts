import { Module } from '@nestjs/common';
import { BenchmarksModule } from '../benchmarks/benchmarks.module.js';
import { FarmsModule } from '../farms/farms.module.js';
import { AnalyticsController } from './analytics.controller.js';
import { AnalyticsService } from './analytics.service.js';
import { IntelligenceClient } from './intelligence.client.js';

@Module({
  imports: [FarmsModule, BenchmarksModule],
  controllers: [AnalyticsController],
  providers: [AnalyticsService, IntelligenceClient],
  exports: [IntelligenceClient, AnalyticsService],
})
export class AnalyticsModule {}
