import { Module } from '@nestjs/common';
import { FarmAccessGuard } from './farm-access.guard.js';
import { FarmsController } from './farms.controller.js';
import { FarmsService } from './farms.service.js';
import { MembersController } from './members.controller.js';
import { MembersService } from './members.service.js';

@Module({
  controllers: [FarmsController, MembersController],
  providers: [FarmsService, MembersService, FarmAccessGuard],
  exports: [FarmAccessGuard],
})
export class FarmsModule {}
