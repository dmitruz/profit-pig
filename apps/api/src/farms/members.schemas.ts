import { z } from 'zod';
import { idParam } from '../common/schemas.js';

/** `owner` is not assignable: a farm has exactly one owner (farms.owner_id). */
export const AssignableRole = z.enum(['manager', 'analyst', 'viewer']);

export const AddMemberSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  role: AssignableRole,
});
export type AddMemberDto = z.infer<typeof AddMemberSchema>;

export const UpdateMemberSchema = z.object({ role: AssignableRole });
export type UpdateMemberDto = z.infer<typeof UpdateMemberSchema>;

export const MemberParamsSchema = z.object({ userId: idParam });
export type MemberParams = z.infer<typeof MemberParamsSchema>;
