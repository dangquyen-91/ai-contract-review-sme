import { z } from 'zod';
import { CLAUSE_CATEGORIES } from '../models/clauseTypeTaxonomy.model';

export const MAX_POLICY_RULES = 100;

export const POLICY_RULE_CODE = /^CTY-\d{3}$/;

const identifier = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9_]{0,63}$/, 'Mã không hợp lệ.');

const limit = z.number().finite().min(0, 'Ngưỡng không được âm.');

export const policyTestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('stated'), field: identifier }).strict(),
  z.object({ kind: z.literal('at_most'), field: identifier, limit }).strict(),
  z.object({ kind: z.literal('at_least'), field: identifier, limit }).strict(),
  z.object({ kind: z.literal('is_true'), field: identifier }).strict(),
  z.object({ kind: z.literal('is_false'), field: identifier }).strict(),
  z.object({ kind: z.literal('clause_present'), clauseType: z.enum(CLAUSE_CATEGORIES) }).strict(),
]);

export const policyRuleInputSchema = z
  .object({
    code: z.string().trim().regex(POLICY_RULE_CODE, 'Mã tiêu chí công ty không hợp lệ.').optional(),
    contractType: identifier,
    party: identifier.optional(),
    title: z.string().trim().min(1).max(300).optional(),
    reason: z.string().trim().min(1).max(1000).optional(),
    baseCheck: z
      .string()
      .trim()
      .regex(/^[A-Z]{2,4}-\d{2}$/, 'Mã tiêu chí gốc không hợp lệ.')
      .optional(),
    test: policyTestSchema,
  })
  .strict()
  .refine((rule) => !rule.baseCheck || rule.test.kind === 'at_most' || rule.test.kind === 'at_least', {
    message: 'Chỉ tiêu chí so ngưỡng mới siết được từ một tiêu chí có sẵn.',
    path: ['baseCheck'],
  });

export const saveReviewPolicySchema = z
  .object({
    revision: z.number().int().min(0),
    rules: z.array(policyRuleInputSchema).max(MAX_POLICY_RULES, `Tối đa ${MAX_POLICY_RULES} tiêu chí công ty.`),
  })
  .strict();

export const reviewPolicyOptionsQuerySchema = z.object({ contractType: identifier.optional() }).strict();

export const reviewPolicyHistoryQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export type PolicyRuleInput = z.infer<typeof policyRuleInputSchema>;
export type SaveReviewPolicyInput = z.infer<typeof saveReviewPolicySchema>;
export type ReviewPolicyOptionsQuery = z.infer<typeof reviewPolicyOptionsQuerySchema>;
export type ReviewPolicyHistoryQuery = z.infer<typeof reviewPolicyHistoryQuerySchema>;
