import { Module } from '@nestjs/common';
import { FarmsModule } from '../farms/farms.module.js';
import { AppMailModule } from '../mail/mail.module.js';
import {
  FarmInvitationsController,
  InvitationsController,
} from './invitations.controller.js';
import { InvitationsService } from './invitations.service.js';

@Module({
  imports: [FarmsModule, AppMailModule],
  controllers: [FarmInvitationsController, InvitationsController],
  providers: [InvitationsService],
})
export class InvitationsModule {}
