import { z } from 'zod';
import { organizationIdParamSchema } from './organization.validation';

export const invitationTokenSchema = z.string().regex(/^[a-f0-9]{64}$/, 'Liên kết lời mời không hợp lệ.');
export const invitationTokenBodySchema = z.object({ token: invitationTokenSchema });
export const createInvitationSchema = z.object({
  email: z.string().trim().email().max(254).toLowerCase(),
  role: z.literal('staff'),
});
export const invitationParamsSchema = organizationIdParamSchema.extend({
  invitationId: z.string().regex(/^[a-f\d]{24}$/i, 'Mã lời mời không hợp lệ.'),
});
export const memberParamsSchema = organizationIdParamSchema.extend({
  userId: z.string().regex(/^[a-f\d]{24}$/i, 'Mã tài khoản không hợp lệ.'),
});
export const invitationPaginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});
export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;

export const receivedInvitationParamsSchema = z.object({
  invitationId: z.string().regex(/^[a-f\d]{24}$/i),
});
