import { Module } from '@nestjs/common';
import { FarmAccessGuard } from './farm-access.guard.js';
import { FarmsController } from './farms.controller.js';
import { FarmsService } from './farms.service.js';

@Module({
  controllers: [FarmsController],
  providers: [FarmsService, FarmAccessGuard],
  exports: [FarmAccessGuard],
})
export class FarmsModule {}
