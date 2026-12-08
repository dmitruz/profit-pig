import { Module } from '@nestjs/common';
import { FarmsModule } from '../farms/farms.module.js';
import { FeedController } from './feed.controller.js';
import { FeedService } from './feed.service.js';

@Module({
  imports: [FarmsModule],
  controllers: [FeedController],
  providers: [FeedService],
})
export class FeedModule {}
