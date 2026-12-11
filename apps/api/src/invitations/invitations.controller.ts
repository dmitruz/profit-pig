import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, Public, type AuthUser } from '../auth/auth.decorators.js';
import {
  CurrentFarm,
  FarmAccessGuard,
  FarmRoles,
  type FarmContext,
} from '../farms/farm-access.guard.js';
import {
  CreateInvitationSchema,
  InvitationParamsSchema,
  InvitationTokenSchema,
  type CreateInvitationDto,
  type InvitationParams,
  type InvitationTokenDto,
} from './invitations.schemas.js';
import { InvitationsService } from './invitations.service.js';

@Controller('farms/:farmId/invitations')
@UseGuards(FarmAccessGuard)
export class FarmInvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Post()
  @FarmRoles('owner')
  create(
    @CurrentFarm() farm: FarmContext,
    @CurrentUser() user: AuthUser,
    @Body({ schema: CreateInvitationSchema }) dto: CreateInvitationDto,
  ) {
    return this.invitations.create(farm.farmId, user.id, dto);
  }

  @Get()
  @FarmRoles('owner')
  list(@CurrentFarm() farm: FarmContext) {
    return this.invitations.listPending(farm.farmId);
  }

  @Delete(':invitationId')
  @FarmRoles('owner')
  @HttpCode(204)
  revoke(
    @CurrentFarm() farm: FarmContext,
    @Param({ schema: InvitationParamsSchema }) p: InvitationParams,
  ) {
    return this.invitations.revoke(farm.farmId, p.invitationId);
  }
}

/** Invitee side. The token is sent in the body so it never appears in URLs or access logs. */
@Controller('invitations')
export class InvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Public()
  @Post('preview')
  @HttpCode(200)
  preview(@Body({ schema: InvitationTokenSchema }) dto: InvitationTokenDto) {
    return this.invitations.preview(dto.token);
  }

  @Post('accept')
  @HttpCode(200)
  accept(
    @CurrentUser() user: AuthUser,
    @Body({ schema: InvitationTokenSchema }) dto: InvitationTokenDto,
  ) {
    return this.invitations.accept(dto.token, user);
  }
}
