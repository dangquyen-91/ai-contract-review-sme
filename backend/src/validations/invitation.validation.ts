import { z } from 'zod';
import { organizationIdParamSchema } from './organization.validation';
import { isInternalEmail } from '../utils/internalAccount';

export const invitationTokenSchema = z.string().regex(/^[a-f0-9]{64}$/, 'Liên kết lời mời không hợp lệ.');
export const invitationTokenBodySchema = z.object({ token: invitationTokenSchema });
export const createInvitationSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .toLowerCase()
    .refine((email) => !isInternalEmail(email), 'Không thể mời địa chỉ tài khoản nội bộ.'),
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

export const createInternalMemberSchema = z
  .object({
    name: z.string().trim().min(2, 'Họ tên cần ít nhất 2 ký tự.').max(100),
    username: z
      .string()
      .trim()
      .toLowerCase()
      .regex(
        /^[a-z0-9](?:[a-z0-9._-]{1,28})[a-z0-9]$/,
        'Tên đăng nhập dài 3–30 ký tự, gồm chữ thường không dấu, số, dấu chấm, gạch ngang hoặc gạch dưới.',
      ),
  })
  .strict();
export type CreateInternalMemberInput = z.infer<typeof createInternalMemberSchema>;
