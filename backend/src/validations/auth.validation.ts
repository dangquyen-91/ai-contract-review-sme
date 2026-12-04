import { z } from 'zod';
import { invitationTokenSchema } from './invitation.validation';
import { isInternalEmail } from '../utils/internalAccount';

const commonPasswords = new Set([
  '123456789012',
  'password1234',
  'admin12345678',
  'qwerty123456',
  'lawscan123456',
]);

const emailSchema = z.string().trim().email().max(254).toLowerCase();

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: emailSchema.refine(
    (email) => !isInternalEmail(email),
    'Địa chỉ này dành cho tài khoản nội bộ của tổ chức, không dùng để đăng ký.',
  ),
  password: z
    .string()
    .min(12, 'Mật khẩu cần ít nhất 12 ký tự.')
    .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Mật khẩu không được vượt quá 72 byte.')
    .refine(
      (value) => !commonPasswords.has(value.toLowerCase()),
      'Mật khẩu này quá phổ biến. Hãy chọn mật khẩu khác.',
    ),
  invitationToken: invitationTokenSchema.optional(),
  accountType: z.enum(['personal', 'organization']).optional(),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(1)
    .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Mật khẩu không được vượt quá 72 byte.'),
  remember: z.boolean().optional(),
  invitationToken: invitationTokenSchema.optional(),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1),
  invitationToken: invitationTokenSchema.optional(),
  workspace: z.enum(['personal', 'organization']).optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export const googleLoginSchema = z.object({
  credential: z.string().min(1).max(10000),
  nonce: z.string().regex(/^[a-f0-9]{64}$/),
  remember: z.boolean().optional(),
  invitationToken: invitationTokenSchema.optional(),
});
export const resendVerificationSchema = z.object({
  challengeId: z.string().regex(/^[a-f0-9]{64}$/, 'Yêu cầu xác minh không hợp lệ.'),
  invitationToken: invitationTokenSchema.optional(),
});
export const verifyEmailSchema = resendVerificationSchema.extend({
  code: z.string().regex(/^\d{6}$/, 'Vui lòng nhập mã xác minh gồm 6 chữ số.'),
});
export const forgotPasswordSchema = z.object({
  email: z.string().trim().email().max(254).toLowerCase(),
});
export const resetPasswordSchema = z.object({
  challengeId: z.string().regex(/^[a-f0-9]{64}$/),
  code: z.string().regex(/^\d{6}$/, 'Vui lòng nhập mã xác minh gồm 6 chữ số.'),
  password: registerSchema.shape.password,
});
