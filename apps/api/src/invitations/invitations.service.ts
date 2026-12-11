import {
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { html, LogMailTransport, Mailer, MailTransport } from '@nestjs/mail';
import { createHash, randomBytes } from 'node:crypto';
import type { Env } from '../config.js';
import type { FarmInvitation } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateInvitationDto } from './invitations.schemas.js';

export type EmailStatus = 'sent' | 'not_sent' | 'failed';

const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

@Injectable()
export class InvitationsService {
  private readonly logger = new Logger(InvitationsService.name);
  private readonly appUrl: string;
  private readonly ttlMs: number;
  private readonly delivers: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: Mailer,
    transport: MailTransport,
    config: ConfigService<Env, true>,
  ) {
    this.appUrl = config.get('APP_URL', { infer: true }).replace(/\/$/, '');
    this.ttlMs = config.get('INVITATION_TTL_HOURS', { infer: true }) * 3600_000;
    this.delivers = !(transport instanceof LogMailTransport);
  }

  /**
   * Creates an invitation (replacing a pending one for the same email) and emails the link.
   * The link is returned to the owner only when no email went out, so they can share it.
   */
  async create(farmId: bigint, inviterId: bigint, dto: CreateInvitationDto) {
    const member = await this.prisma.userFarmAccess.findFirst({
      where: { farmId, user: { email: dto.email } },
      select: { id: true },
    });
    if (member)
      throw new ConflictException('User is already a member of this farm');

    const token = randomBytes(32).toString('base64url');
    const invitation = await this.prisma.$transaction(async (tx) => {
      await tx.farmInvitation.updateMany({
        where: { farmId, email: dto.email, ...pending() },
        data: { revokedAt: new Date() },
      });
      return tx.farmInvitation.create({
        data: {
          farmId,
          email: dto.email,
          role: dto.role,
          tokenHash: hashToken(token),
          invitedBy: inviterId,
          expiresAt: new Date(Date.now() + this.ttlMs),
        },
        include: {
          farm: { select: { name: true } },
          inviter: { select: { name: true } },
        },
      });
    });

    const acceptUrl = `${this.appUrl}/invitations/accept#token=${token}`;
    const emailStatus = await this.sendEmail(invitation, acceptUrl);
    this.logger.log('invitation created', {
      invitationId: invitation.id.toString(),
      farmId: farmId.toString(),
      role: dto.role,
      emailStatus,
    });
    return {
      ...toView(invitation),
      emailStatus,
      ...(emailStatus === 'sent' ? {} : { acceptUrl }),
    };
  }

  async listPending(farmId: bigint) {
    const rows = await this.prisma.farmInvitation.findMany({
      where: { farmId, ...pending() },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toView);
  }

  async revoke(farmId: bigint, id: bigint): Promise<void> {
    const { count } = await this.prisma.farmInvitation.updateMany({
      where: { id, farmId, ...pending() },
      data: { revokedAt: new Date() },
    });
    if (count === 0)
      throw new NotFoundException('Pending invitation not found');
  }

  /** Public: what the invitee sees before signing in or registering. */
  async preview(token: string) {
    const inv = await this.findUsable(token);
    return {
      farmName: inv.farm.name,
      role: inv.role,
      email: inv.email,
      invitedBy: inv.inviter.name,
      expiresAt: inv.expiresAt.toISOString(),
    };
  }

  /** The signed-in user's email must be the invited one. */
  async accept(token: string, user: { id: bigint; email: string }) {
    const inv = await this.findUsable(token);
    if (inv.email !== user.email.toLowerCase())
      throw new ForbiddenException(
        'This invitation was sent to a different email address',
      );
    return this.prisma.$transaction(async (tx) => {
      const claimed = await tx.farmInvitation.updateMany({
        where: { id: inv.id, ...pending() },
        data: { acceptedAt: new Date() },
      });
      if (claimed.count === 0)
        throw new GoneException('Invitation is no longer valid');
      const existing = await tx.userFarmAccess.findUnique({
        where: { farmId_userId: { farmId: inv.farmId, userId: user.id } },
      });
      if (existing)
        throw new ConflictException('You are already a member of this farm');
      await tx.userFarmAccess.create({
        data: { farmId: inv.farmId, userId: user.id, role: inv.role },
      });
      return {
        farmId: inv.farmId.toString(),
        farmName: inv.farm.name,
        role: inv.role,
      };
    });
  }

  private async findUsable(token: string) {
    const inv = await this.prisma.farmInvitation.findUnique({
      where: { tokenHash: hashToken(token) },
      include: {
        farm: { select: { name: true } },
        inviter: { select: { name: true } },
      },
    });
    if (!inv) throw new NotFoundException('Invitation not found');
    if (inv.acceptedAt) throw new GoneException('Invitation was already used');
    if (inv.revokedAt) throw new GoneException('Invitation was revoked');
    if (inv.expiresAt <= new Date())
      throw new GoneException('Invitation has expired');
    return inv;
  }

  private async sendEmail(
    inv: FarmInvitation & { farm: { name: string }; inviter: { name: string } },
    acceptUrl: string,
  ): Promise<EmailStatus> {
    const subject = `${inv.inviter.name} invited you to ${inv.farm.name} on PROFIT Pig`;
    const expires = inv.expiresAt.toISOString().slice(0, 10);
    try {
      await this.mailer.send({
        to: inv.email,
        subject,
        text:
          `${inv.inviter.name} invited you to join the farm "${inv.farm.name}" as ${inv.role}.\n\n` +
          `Accept the invitation: ${acceptUrl}\n\n` +
          `The link is valid until ${expires}. If you did not expect this email, ignore it.`,
        html: html`<p>
            ${inv.inviter.name} invited you to join the farm
            <strong>${inv.farm.name}</strong> as ${inv.role}.
          </p>
          <p><a href="${acceptUrl}">Accept the invitation</a></p>
          <p>
            The link is valid until ${expires}. If you did not expect this
            email, ignore it.
          </p>`,
      });
      return this.delivers ? 'sent' : 'not_sent';
    } catch (e) {
      this.logger.error('invitation email failed', {
        invitationId: inv.id.toString(),
        error: e instanceof Error ? e.message : String(e),
      });
      return 'failed';
    }
  }
}

function pending() {
  return { acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } };
}

function toView(inv: FarmInvitation) {
  return {
    id: inv.id.toString(),
    email: inv.email,
    role: inv.role,
    expiresAt: inv.expiresAt.toISOString(),
    createdAt: inv.createdAt.toISOString(),
  };
}
