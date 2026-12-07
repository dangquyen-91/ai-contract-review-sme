import { z } from 'zod';
import { PLAN_CODE_PATTERN, TOP_UP_PACK_CODES, TRIAL_MAX_DAYS } from '../models/subscription.model';
import { BUSINESS_TRIAL_CODE } from '../services/billing/planCatalog.service';

const MAX_PRICE = 100_000_000;
const MAX_UNITS = 1_000_000;
const count = (min: number, max = MAX_UNITS) => z.number().int().min(min).max(max);
const name = z.string().trim().min(2).max(60);
// The version the Manager edited; a stale one is rejected instead of overwriting newer changes.
const updatedAt = z.coerce.date();
const atLeastOneChange = (value: Record<string, unknown>) =>
  Object.keys(value).some((key) => key !== 'updatedAt' && value[key] !== undefined);
const CHANGE_REQUIRED = 'Vui lòng cập nhật ít nhất một trường.';

const PLAN_CODE_RULE = 'Mã gói dài 3–40 ký tự, bắt đầu bằng chữ thường, chỉ gồm chữ thường không dấu, số và dấu gạch dưới.';
// The business trial is granted by the system and never managed in the catalog.
const planCode = z
  .string()
  .regex(PLAN_CODE_PATTERN, PLAN_CODE_RULE)
  .refine((code) => code !== BUSINESS_TRIAL_CODE, 'Gói dùng thử được hệ thống cấp và không thể quản lý tại đây.');
export const planCodeParams = z.object({ code: planCode });
export const topUpPackCodeParams = z.object({ code: z.enum(TOP_UP_PACK_CODES) });

export const updatePlanBody = z
  .object({
    updatedAt,
    name: name.optional(),
    price: count(0, MAX_PRICE).optional(),
    analysisLimit: count(0).optional(),
    draftingLimit: count(0).optional(),
    chatLimit: count(0).optional(),
    memberLimit: count(1, 1000).optional(),
    expertSupport: z.boolean().optional(),
  })
  .strict()
  .refine(atLeastOneChange, CHANGE_REQUIRED);

// The business trial is never sold: only its length, units and seats change.
export const updateTrialBody = z
  .object({
    updatedAt,
    durationDays: count(1, TRIAL_MAX_DAYS).optional(),
    analysisLimit: count(0).optional(),
    draftingLimit: count(0).optional(),
    chatLimit: count(0).optional(),
    memberLimit: count(1, 1000).optional(),
  })
  .strict()
  .refine(atLeastOneChange, CHANGE_REQUIRED);

export const updateTopUpPackBody = z
  .object({
    updatedAt,
    name: name.optional(),
    units: count(1).optional(),
    price: count(1, MAX_PRICE).optional(),
  })
  .strict()
  .refine(atLeastOneChange, CHANGE_REQUIRED);

export const createPlanBody = z
  .object({
    code: z.string().trim().pipe(planCode),
    name,
    audience: z.enum(['personal', 'business']),
    price: count(0, MAX_PRICE),
    analysisLimit: count(0),
    draftingLimit: count(0),
    chatLimit: count(0),
    memberLimit: count(1, 1000),
    expertSupport: z.boolean().default(false),
  })
  .strict();

export const planStatusBody = z.object({ updatedAt, isActive: z.boolean() }).strict();
