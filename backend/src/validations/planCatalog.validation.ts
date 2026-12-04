import { z } from 'zod';
import { TOP_UP_PACK_CODES } from '../models/subscription.model';
import { MANAGED_PLAN_CODES } from '../services/billing/planCatalog.service';

const MAX_PRICE = 100_000_000;
const MAX_UNITS = 1_000_000;
const count = (min: number, max = MAX_UNITS) => z.number().int().min(min).max(max);
const name = z.string().trim().min(2).max(60);
// The version the Manager edited; a stale one is rejected instead of overwriting newer changes.
const updatedAt = z.coerce.date();
const atLeastOneChange = (value: Record<string, unknown>) =>
  Object.keys(value).some((key) => key !== 'updatedAt' && value[key] !== undefined);
const CHANGE_REQUIRED = 'Vui lòng cập nhật ít nhất một trường.';

export const planCodeParams = z.object({ code: z.enum(MANAGED_PLAN_CODES) });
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

export const updateTopUpPackBody = z
  .object({
    updatedAt,
    name: name.optional(),
    units: count(1).optional(),
    price: count(1, MAX_PRICE).optional(),
  })
  .strict()
  .refine(atLeastOneChange, CHANGE_REQUIRED);
