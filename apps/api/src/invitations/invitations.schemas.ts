import { z } from 'zod';
import { idParam } from '../common/schemas.js';
import { AssignableRole } from '../farms/members.schemas.js';

export const CreateInvitationSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  role: AssignableRole,
});
export type CreateInvitationDto = z.infer<typeof CreateInvitationSchema>;

export const InvitationParamsSchema = z.object({ invitationId: idParam });
export type InvitationParams = z.infer<typeof InvitationParamsSchema>;

/** The token travels in the body, never in the URL, so it does not end up in access logs. */
export const InvitationTokenSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'Invalid invitation token'),
});
export type InvitationTokenDto = z.infer<typeof InvitationTokenSchema>;
