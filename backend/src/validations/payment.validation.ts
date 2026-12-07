import { z } from 'zod';
import { PLAN_CODE_PATTERN, TOP_UP_PACK_CODES } from '../models/subscription.model';
import { PAYMENT_ACTIONS } from '../models/payment.model';
import { PAYMENT_HISTORY_INVOICES, PAYMENT_HISTORY_PURPOSES, PAYMENT_HISTORY_STATUSES } from '../services/billing/paymentHistory.service';

const subscriptionPaymentSchema = z
  .object({
    planCode: z.string().regex(PLAN_CODE_PATTERN, 'Mã gói không hợp lệ.'),
    action: z.enum(PAYMENT_ACTIONS),
  })
  .strict();
export const createPaymentSchema = z.union([
  subscriptionPaymentSchema,
  z
    .object({
      purpose: z.literal('contract_review'),
      action: z.literal('purchase'),
      contractId: z.string().regex(/^[a-f\d]{24}$/i),
      versionId: z.string().regex(/^[a-f\d]{24}$/i),
      expectedAmount: z.number().int().positive(),
    })
    .strict(),
  z
    .object({
      purpose: z.literal('top_up'),
      action: z.literal('purchase'),
      packCode: z.enum(TOP_UP_PACK_CODES),
      expectedAmount: z.number().int().positive(),
    })
    .strict(),
]);
export const paymentParamsSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'Mã tổ chức không hợp lệ.'),
  orderCode: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER),
});
export const paymentListSchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
});
export const managerPaymentListSchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(PAYMENT_HISTORY_STATUSES).or(z.literal('')).default(''),
  purpose: z.enum(PAYMENT_HISTORY_PURPOSES).or(z.literal('')).default(''),
  search: z.string().trim().max(100).default(''),
  invoice: z.enum(PAYMENT_HISTORY_INVOICES).or(z.literal('')).default(''),
});

// A VAT invoice is sent to this address by LawScan's e-invoice provider.
export const invoiceRequestSchema = z.object({ email: z.string().trim().email().max(254).toLowerCase() }).strict();
export const managerPaymentParamsSchema = z.object({ orderCode: z.coerce.number().int().positive() });
export const invoiceIssuedSchema = z.object({ invoiceNumber: z.string().trim().min(1).max(50) }).strict();
