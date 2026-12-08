import { z } from 'zod';
import { PLAN_CODE_PATTERN } from '../models/subscription.model';
import { AppError } from '../errors/AppError';
import { Request } from 'express';

// The plan itself is looked up by the service: Managers can add plans at any time.
const planCode = z.string().regex(PLAN_CODE_PATTERN, 'Mã gói không hợp lệ.');
export const downgradeSchema = z.object({ planCode });
export const planQuoteSchema = z.object({ planCode });

export function getIdempotencyKey(req: Request) {
  const key = req.get('Idempotency-Key');
  if (!key || !/^[a-zA-Z0-9_-]{8,128}$/.test(key)) {
    throw AppError.badRequest('Thiếu mã yêu cầu hợp lệ. Vui lòng tải lại trang và thử lại.');
  }
  return key;
}
