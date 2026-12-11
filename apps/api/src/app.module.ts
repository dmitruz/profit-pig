import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AnalyticsModule } from './analytics/analytics.module.js';
import { AuthModule } from './auth/auth.module.js';
import { BenchmarksModule } from './benchmarks/benchmarks.module.js';
import { validateEnv } from './config.js';
import { FarmsModule } from './farms/farms.module.js';
import { FeedModule } from './feed/feed.module.js';
import { FinanceModule } from './finance/finance.module.js';
import { ImportsModule } from './imports/imports.module.js';
import { HealthModule } from './health/health.module.js';
import { InvitationsModule } from './invitations/invitations.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ProductionModule } from './production/production.module.js';
import { SemenModule } from './semen/semen.module.js';
import { ScenariosModule } from './scenarios/scenarios.module.js';
import { SalesModule } from './sales/sales.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    PrismaModule,
    AuthModule,
    FarmsModule,
    ProductionModule,
    FinanceModule,
    SalesModule,
    FeedModule,
    SemenModule,
    BenchmarksModule,
    AnalyticsModule,
    ImportsModule,
    ScenariosModule,
    HealthModule,
    InvitationsModule,
  ],
})
export class AppModule {}
