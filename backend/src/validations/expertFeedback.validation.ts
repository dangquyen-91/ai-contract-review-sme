import { z } from 'zod';
import { LOW_RATING_MAX } from '../models/expertFeedback.model';
import { ENCRYPTED_PREFIX } from '../utils/fieldEncryption';

const attempt = z.number().int().min(1).max(100000);
const period = z.enum(['all', 'week', 'month', 'quarter', 'year']).default('all');
const page = z.coerce.number().int().min(1).max(10000).default(1);
const limit = z.coerce.number().int().min(1).max(50).default(10);

export const expertFeedbackQuerySchema = z
  .object({ attempt: z.coerce.number().pipe(attempt).optional() })
  .strict();

export const saveExpertFeedbackSchema = z
  .object({
    attempt,
    rating: z.number().int().min(1).max(5),
    comment: z
      .string()
      .trim()
      .max(1000)
      .refine(
        (value) => !value.startsWith(ENCRYPTED_PREFIX),
        'Nhận xét bắt đầu bằng ký hiệu dành riêng cho hệ thống.',
      )
      .optional(),
  })
  .strict()
  .refine((value) => value.rating > LOW_RATING_MAX || Boolean(value.comment), {
    message: 'Vui lòng cho biết lý do khi chấm 1–2 sao.',
    path: ['comment'],
  });

export const ownFeedbackQuerySchema = z.object({ period, page, limit }).strict();
export const expertRatingsQuerySchema = z.object({ period }).strict();
export const managedFeedbackQuerySchema = z
  .object({
    period,
    page,
    limit,
    expertId: z.string().regex(/^[a-f\d]{24}$/i, 'Mã chuyên gia không hợp lệ.').optional(),
    // A star value, or "low" for every rating that needs attention.
    rating: z.enum(['low', '1', '2', '3', '4', '5']).optional(),
  })
  .strict();

export type SaveExpertFeedback = z.infer<typeof saveExpertFeedbackSchema>;
export type FeedbackPeriod = z.infer<typeof period>;
export type OwnFeedbackQuery = z.infer<typeof ownFeedbackQuerySchema>;
export type ManagedFeedbackQuery = z.infer<typeof managedFeedbackQuerySchema>;
