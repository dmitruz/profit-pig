import { Module } from '@nestjs/common';
import { FarmsModule } from '../farms/farms.module.js';
import { SemenController } from './semen.controller.js';
import { SemenService } from './semen.service.js';

@Module({
  imports: [FarmsModule],
  controllers: [SemenController],
  providers: [SemenService],
})
export class SemenModule {}
