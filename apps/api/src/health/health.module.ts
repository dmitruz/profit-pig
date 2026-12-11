import { Module } from '@nestjs/common';
import { AnalyticsModule } from '../analytics/analytics.module.js';
import { HealthController } from './health.controller.js';

@Module({
  imports: [AnalyticsModule],
  controllers: [HealthController],
})
export class HealthModule {}
