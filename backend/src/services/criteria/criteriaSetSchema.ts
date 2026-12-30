import { z } from 'zod';
import { CLAUSE_CATEGORIES } from '../../models/clauseTypeTaxonomy.model';
import { LEGAL_SOURCE_CATALOG, LegalSourceCode } from '../legal/legalSourceCatalog.data';

export const CHECK_GROUPS = ['clarity', 'completeness', 'balance', 'compliance'] as const;
export type CheckGroup = (typeof CHECK_GROUPS)[number];

export const ISSUE_GROUPS = [...CHECK_GROUPS, 'drafting', 'policy'] as const;
export type IssueGroup = (typeof ISSUE_GROUPS)[number];

export const FAILED_CHECK_LABELS: Record<IssueGroup, string> = {
  clarity: 'Chưa rõ ràng',
  completeness: 'Thiếu nội dung',
  balance: 'Nên thương lượng',
  compliance: 'Vi phạm',
  drafting: 'Lỗi soạn thảo',
  policy: 'Trái chuẩn công ty',
};

export const UNVERIFIED_COMPLIANCE_LABEL = 'Chưa xác minh được';
export const NOT_CHECKED_LABEL = 'Không kiểm tra được';
export const NO_VERIFIED_LEGAL_BASIS = 'Không có căn cứ pháp lý được xác minh';
export const FALLBACK_RULE_PREFIX = 'Quy định áp dụng khi hợp đồng không thoả thuận';

export const ASPECTS = ['who', 'what', 'how_much', 'when', 'where', 'how', 'condition'] as const;
export type Aspect = (typeof ASPECTS)[number];

export const EVIDENCE_STANDARDS = ['standard', 'strict'] as const;
export type EvidenceStandard = (typeof EVIDENCE_STANDARDS)[number];

export const EVIDENCE_STANDARD_LABELS: Record<EvidenceStandard, { label: string; description: string }> = {
  standard: {
    label: 'Thông thường',
    description: 'Thông tin AI đọc được nhưng trích dẫn không chứng minh được thì tiêu chí được ghi là không kiểm tra được.',
  },
  strict: {
    label: 'Chặt chẽ',
    description: 'Thông tin chỉ được ghi nhận khi trích dẫn từ hợp đồng chứng minh được; không chứng minh được thì coi như hợp đồng không nêu.',
  },
};

export const ASPECT_NAMES: Record<Aspect, string> = {
  who: 'Ai',
  what: 'Cái gì',
  how_much: 'Bao nhiêu',
  when: 'Khi nào',
  where: 'Ở đâu',
  how: 'Như thế nào',
  condition: 'Điều kiện',
};

export const FIELD_KINDS = [
  'party',
  'text',
  'money',
  'number',
  'percent',
  'interest_rate',
  'months',
  'days',
  'hours',
  'date_or_event',
  'boolean',
] as const;
export type FieldKind = (typeof FIELD_KINDS)[number];

export const NUMERIC_FIELD_KINDS: FieldKind[] = ['money', 'number', 'percent', 'interest_rate', 'months', 'days', 'hours'];

export const CHECK_TEST_KINDS = [
  'stated',
  'all_stated',
  'at_most',
  'at_least',
  'at_most_tiered',
  'at_least_tiered',
  'fails_when_all',
  'clause_present',
] as const;
export const FIELD_CONDITION_OPS = ['greater_than', 'less_than', 'is_true', 'not_stated'] as const;
export const BASIS_KINDS = ['criterion', 'practice', 'policy', 'law'] as const;

export const BASIS_LABELS: Record<(typeof BASIS_KINDS)[number], string> = {
  law: 'Quy định pháp luật',
  criterion: 'Tiêu chí chuyên môn',
  practice: 'Thông lệ',
  policy: 'Chính sách hệ thống',
};
export const REVIEW_STATUSES = ['draft', 'approved', 'rejected'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

const LEGAL_SOURCE_CODES = Object.keys(LEGAL_SOURCE_CATALOG) as [LegalSourceCode, ...LegalSourceCode[]];

const text = (max: number) => z.string().trim().min(1).max(max);
const identifier = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9_]{0,63}$/, 'Mã chỉ gồm chữ thường, số và dấu gạch dưới, bắt đầu bằng chữ.');
const limitNumber = z.number().finite();

export const factCodeSchema = identifier;
export const contractTypeSchema = identifier;
export const clauseCategorySchema = z.enum(CLAUSE_CATEGORIES);

export const factDefinitionSchema = z
  .object({
    code: factCodeSchema,
    label: text(200),
    extraction: text(2000),
  })
  .strict();

export const criteriaSetFieldSchema = z
  .object({
    key: identifier,
    label: text(200),
    aspect: z.enum(ASPECTS),
    kind: z.enum(FIELD_KINDS),
    deferrable: z.boolean().optional(),
    evidenceStandard: z.enum(EVIDENCE_STANDARDS).optional(),
    contractTypes: z.array(contractTypeSchema).min(1).optional(),
    extraction: text(2000),
  })
  .strict();

export const notApplicableAspectSchema = z
  .object({
    aspect: z.enum(ASPECTS),
    reason: text(1000),
  })
  .strict();

export const legalArticleRefSchema = z
  .object({
    sourceCode: z.enum(LEGAL_SOURCE_CODES),
    article: z.number().int().positive(),
    clause: z.number().int().positive().optional(),
    verifyText: text(1000),
  })
  .strict();

export const applicabilitySchema = z
  .object({
    contractTypes: z.array(contractTypeSchema),
    industries: z.array(identifier).min(1).optional(),
    partyRoles: z.array(identifier).optional(),
    requiresUserParty: z.boolean().optional(),
    facts: z.array(factCodeSchema).optional(),
  })
  .strict();

const fieldKey = identifier;

export const fieldConditionSchema = z.discriminatedUnion('op', [
  z.object({ field: fieldKey, op: z.literal('greater_than'), value: limitNumber }).strict(),
  z.object({ field: fieldKey, op: z.literal('less_than'), value: limitNumber }).strict(),
  z.object({ field: fieldKey, op: z.literal('is_true') }).strict(),
  z.object({ field: fieldKey, op: z.literal('not_stated') }).strict(),
]);

export const limitTierSchema = z
  .object({
    facts: z.array(factCodeSchema),
    limit: limitNumber,
  })
  .strict();

export const checkTestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('stated'), field: fieldKey }).strict(),
  z.object({ kind: z.literal('all_stated'), fields: z.array(fieldKey) }).strict(),
  z.object({ kind: z.literal('at_most'), field: fieldKey, limit: limitNumber }).strict(),
  z.object({ kind: z.literal('at_least'), field: fieldKey, limit: limitNumber }).strict(),
  z
    .object({
      kind: z.literal('at_most_tiered'),
      field: fieldKey,
      tiers: z.array(limitTierSchema),
      absoluteLimit: limitNumber.optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('at_least_tiered'),
      field: fieldKey,
      tiers: z.array(limitTierSchema),
      absoluteLimit: limitNumber.optional(),
    })
    .strict(),
  z.object({ kind: z.literal('fails_when_all'), conditions: z.array(fieldConditionSchema).min(1) }).strict(),
  z.object({ kind: z.literal('clause_present'), clauseType: clauseCategorySchema }).strict(),
]);

export const checkBasisSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.enum(['criterion', 'practice', 'policy']),
      statement: text(2000),
      references: z.array(legalArticleRefSchema).optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('law'),
      statement: text(2000),
      articles: z.array(legalArticleRefSchema).min(1),
    })
    .strict(),
]);

export const fallbackRuleSchema = z
  .object({
    contractTypes: z.array(contractTypeSchema),
    facts: z.array(factCodeSchema).optional(),
    statement: text(2000),
    article: legalArticleRefSchema,
  })
  .strict();

export const checkReviewSchema = z
  .object({
    status: z.enum(REVIEW_STATUSES),
    note: text(1000).optional(),
  })
  .strict();

export const criteriaSetCheckSchema = z
  .object({
    code: text(20),
    group: z.enum(CHECK_GROUPS),
    title: text(300),
    appliesTo: applicabilitySchema,
    test: checkTestSchema,
    basis: checkBasisSchema,
    question: text(1000).optional(),
    whyItMatters: text(2000),
    suggestion: text(2000).optional(),
    fallbackRules: z.array(fallbackRuleSchema).optional(),
    replacesRule: text(100).optional(),
    review: checkReviewSchema,
  })
  .strict();

export const clauseCriteriaSetSchema = z
  .object({
    clauseTypes: z.array(clauseCategorySchema),
    title: text(200),
    fields: z.array(criteriaSetFieldSchema),
    notApplicable: z.array(notApplicableAspectSchema),
    checks: z.array(criteriaSetCheckSchema),
  })
  .strict();

export const requiredContentItemSchema = z
  .object({
    ref: legalArticleRefSchema.extend({ point: text(10).optional() }).strict(),
    content: text(1000),
    binding: z.enum(['law', 'practice']),
    checks: z.array(text(20)),
    notChecked: text(1000).optional(),
  })
  .strict();

export const contractCriteriaSetSchema = z
  .object({
    contractType: contractTypeSchema,
    title: text(200),
    fields: z.array(criteriaSetFieldSchema),
    checks: z.array(criteriaSetCheckSchema),
    requiredContent: z.array(requiredContentItemSchema),
  })
  .strict();

export const factListSchema = z.array(factDefinitionSchema);

export const criteriaSetBundleSchema = z
  .object({
    facts: factListSchema,
    clauseCriteriaSets: z.array(clauseCriteriaSetSchema),
    contractCriteriaSets: z.array(contractCriteriaSetSchema),
  })
  .strict();

export type FactDefinition = z.infer<typeof factDefinitionSchema>;
export type ContractFact = string;
export type CriteriaSetField = z.infer<typeof criteriaSetFieldSchema>;
export type NotApplicableAspect = z.infer<typeof notApplicableAspectSchema>;
export type LegalArticleRef = z.infer<typeof legalArticleRefSchema>;
export type Applicability = z.infer<typeof applicabilitySchema>;
export type FieldCondition = z.infer<typeof fieldConditionSchema>;
export type LimitTier = z.infer<typeof limitTierSchema>;
export type CheckTest = z.infer<typeof checkTestSchema>;
export type CheckBasis = z.infer<typeof checkBasisSchema>;
export type FallbackRule = z.infer<typeof fallbackRuleSchema>;
export type CheckReview = z.infer<typeof checkReviewSchema>;
export type CriteriaSetCheck = z.infer<typeof criteriaSetCheckSchema>;
export type ClauseCriteriaSet = z.infer<typeof clauseCriteriaSetSchema>;
export type RequiredContentItem = z.infer<typeof requiredContentItemSchema>;
export type ContractCriteriaSet = z.infer<typeof contractCriteriaSetSchema>;
export type CriteriaSetBundle = z.infer<typeof criteriaSetBundleSchema>;
