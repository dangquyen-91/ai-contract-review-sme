import { z } from 'zod';
import { CONTRACT_STATUSES } from '../models/contract.model';

const codeSchema = z.string().trim().min(1).max(50);

export const createContractSchema = z.object({
  title: z.string().trim().min(2).max(300).optional(),
  type: codeSchema.optional(),
  ourParty: codeSchema.optional(),
  industry: codeSchema.optional(),
  allowDuplicate: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});

export const createContractVersionSchema = z.object({
  note: z.string().trim().max(300).optional(),
});

export const attachVersionSchema = z.object({
  sourceContractId: z.string().regex(/^[a-f\d]{24}$/i, 'Mã hợp đồng không hợp lệ.'),
  note: z.string().trim().max(300).optional(),
});

export const versionParamSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'Mã hợp đồng không hợp lệ.'),
  versionId: z.string().regex(/^[a-f\d]{24}$/i, 'Mã phiên bản không hợp lệ.'),
});

export const confirmContractProfileSchema = z.object({
  type: codeSchema,
  ourParty: codeSchema.optional(),
  industry: codeSchema.nullable().optional(),
});

export const CONTRACT_SORT_FIELDS = [
  'createdAt',
  'updatedAt',
  'title',
  'type',
  'status',
  'issueCount',
] as const;

export const listContractsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  sortBy: z.enum(CONTRACT_SORT_FIELDS).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
  type: codeSchema.optional(),
  industry: codeSchema.optional(),
  status: z.enum(CONTRACT_STATUSES).optional(),
  issues: z.enum(['violations', 'any', 'none']).optional(),
  verificationStatus: z
    .enum(['not_sent', 'requested', 'in_progress', 'approved', 'returned'])
    .optional(),
  search: z.string().trim().max(300).optional(),
});

export const contractIdParamSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'Mã hợp đồng không hợp lệ.'),
});

export const versionQuerySchema = z.object({
  versionId: z
    .string()
    .regex(/^[a-f\d]{24}$/i, 'Mã phiên bản không hợp lệ.')
    .optional(),
});

export const versionCompareQuerySchema = z.object({
  from: z.string().regex(/^[a-f\d]{24}$/i, 'Mã phiên bản không hợp lệ.').optional(),
  to: z.string().regex(/^[a-f\d]{24}$/i, 'Mã phiên bản không hợp lệ.').optional(),
});

export const resultQuerySchema = versionQuerySchema.extend({
  reviewId: z
    .string()
    .regex(/^[a-f\d]{24}$/i, 'Mã lượt rà soát không hợp lệ.')
    .optional(),
});

export const contractTextQuerySchema = versionQuerySchema.extend({
  redacted: z.enum(['true', 'false']).optional(),
  redactionMode: z.enum(['token', 'partial']).optional(),
});

export const contractFileQuerySchema = versionQuerySchema.extend({
  redacted: z.enum(['true', 'false']).optional(),
});

export const shareSummaryQuerySchema = z.object({
  expectedUpdatedAt: z.string().datetime().optional(),
});

export const analysisFocusBodySchema = z.object({
  analysisFocus: z.string().trim().min(1).max(1000).optional(),
  billing: z
    .object({ versionId: z.string().regex(/^[a-f\d]{24}$/i), units: z.number().int().positive() })
    .strict()
    .optional(),
});

export const chatMessageBodySchema = z.object({
  message: z.string().trim().min(1).max(5000),
});

export type CreateContractInput = z.infer<typeof createContractSchema>;
export type ListContractsQuery = z.infer<typeof listContractsQuerySchema>;

export const findingParamSchema = contractIdParamSchema.extend({
  findingId: z.string().regex(/^[a-f\d]{24}$/i, 'Mã vấn đề không hợp lệ.'),
});

export const updateProposedRevisionBodySchema = z
  .object({
    revisedText: z.string().trim().min(1).max(10000).optional(),
    reason: z.string().trim().min(1).max(2000).optional(),
  })
  .refine((v) => v.revisedText !== undefined || v.reason !== undefined, {
    message: 'Vui lòng nhập nội dung sửa đổi hoặc lý do.',
  });

const issueSourceSchema = z.enum(['playbook', 'document', 'company']);

export const issueParamSchema = contractIdParamSchema.extend({
  code: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/, 'Mã tiêu chí không hợp lệ.'),
});

export const issueDecisionBodySchema = z
  .object({
    source: issueSourceSchema,
    decision: z.enum(['request_change', 'accept_risk']),
    note: z.string().trim().max(2000).optional(),
  })
  .strict();

export const issueSourceQuerySchema = z.object({ source: issueSourceSchema });

export const approvalActionParamSchema = contractIdParamSchema.extend({
  action: z.enum(['submit', 'approve', 'reject']),
});

export const approvalBodySchema = z
  .object({ note: z.string().trim().max(2000).optional() })
  .strict();

export const issueProposalBodySchema = z
  .object({
    source: issueSourceSchema,
    revisedText: z.string().max(10000).nullable().optional(),
    reason: z.string().max(2000).nullable().optional(),
  })
  .strict()
  .refine((v) => v.revisedText !== undefined || v.reason !== undefined, {
    message: 'Vui lòng nhập nội dung đề xuất hoặc lý do.',
  });
