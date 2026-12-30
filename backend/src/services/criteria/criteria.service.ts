import { AppError } from '../../errors/AppError';
import { ClauseModel } from '../../models/clause.model';
import { ContractModel } from '../../models/contract.model';
import { ReviewModel } from '../../models/review.model';
import { getTaxonomyByCodes } from '../analysis/clauseTypeTaxonomy.service';
import { industryName, isIndustryCode, resolveContractProfile, resolveIndustryCode } from '../contract/contractProfile.service';
import { LEGAL_SOURCE_CATALOG } from '../legal/legalSourceCatalog.data';
import { DOCUMENT_CHECKS } from './documentChecks.data';
import { applicableChecks } from './criteriaSet.service';
import { loadPolicySnapshot, PolicyRule } from './companyPolicy.service';
import { COMPANY_TOPIC, UNIT_SUFFIX } from './criteriaSetEvaluation.service';
import type { CriteriaSetRegistry } from './criteriaSetRegistry';
import { getActiveCriteriaSet } from './criteriaSetRelease.service';
import {
  BASIS_LABELS,
  CheckBasis,
  FAILED_CHECK_LABELS,
  IssueGroup,
  LegalArticleRef,
  CriteriaSetCheck,
  CriteriaSetField,
} from './criteriaSetSchema';
import { CriterionResult, DOCUMENT_TOPIC } from './reviewCriteria';

type Party = { code: string; name: string };

const NEUTRAL_NOTE = 'Chưa chọn bên của bạn trong hợp đồng, nên kết luận được nêu chung cho cả hai bên.';

const COMPANY_BASIS_LABEL = 'Chính sách công ty';
const COMPANY_WHY = 'Công ty đã đặt tiêu chí này làm chuẩn nội bộ cho hợp đồng loại này.';

const lowerFirst = (text: string) => text.charAt(0).toLocaleLowerCase('vi') + text.slice(1);

interface BasisView {
  kind: CheckBasis['kind'] | 'company';
  label: string;
  statement: string;
  legalRefs: string[];
}

function articleText(ref: LegalArticleRef & { point?: string }) {
  return [
    ref.point ? `điểm ${ref.point}` : '',
    ref.clause ? `khoản ${ref.clause}` : '',
    `Điều ${ref.article}`,
    LEGAL_SOURCE_CATALOG[ref.sourceCode] ?? ref.sourceCode,
  ]
    .filter(Boolean)
    .join(' ');
}

function basisView(basis: CheckBasis): BasisView {
  const refs = basis.kind === 'law' ? basis.articles : (basis.references ?? []);
  return {
    kind: basis.kind,
    label: BASIS_LABELS[basis.kind],
    statement: basis.statement,
    legalRefs: [...new Set(refs.map(articleText))],
  };
}

function thresholdOf(check: CriteriaSetCheck, fields: CriteriaSetField[], registry: CriteriaSetRegistry) {
  const test = check.test;
  if (test.kind !== 'at_most' && test.kind !== 'at_least' && test.kind !== 'at_most_tiered' && test.kind !== 'at_least_tiered') {
    return undefined;
  }
  const field = fields.find((item) => item.key === test.field);
  const unit = (field && UNIT_SUFFIX[field.kind]) ?? '';
  const kind = test.kind === 'at_most' || test.kind === 'at_most_tiered' ? 'at_most' : 'at_least';
  const factText = (facts: string[]) => facts.map((fact) => lowerFirst(registry.fact(fact)?.label ?? fact)).join(' và ');
  if (test.kind === 'at_most' || test.kind === 'at_least') {
    return { kind, field: field?.label ?? test.field, unit, limit: test.limit };
  }
  return {
    kind,
    field: field?.label ?? test.field,
    unit,
    limit: test.absoluteLimit,
    tiers: test.tiers.map((tier) => ({ limit: tier.limit, when: factText(tier.facts) })),
  };
}

interface CriterionView {
  code: string;
  group: IssueGroup;
  failedLabel: string;
  title: string;
  question?: string;
  whyItMatters: string;
  basis: BasisView;
  threshold?: ReturnType<typeof thresholdOf>;
  conditions: string[];
  applies: 'yes' | 'conditional' | 'other_party';
  notes: string[];
  industry?: { code: string; name: string };
}

function criterionView(
  check: CriteriaSetCheck,
  fields: CriteriaSetField[],
  registry: CriteriaSetRegistry,
  parties: Party[],
  partyCode: string | undefined,
  industry: string | null,
): CriterionView {
  const { partyRoles, requiresUserParty, facts = [] } = check.appliesTo;
  const forParties = parties.filter((party) => partyRoles?.includes(party.code)).map((party) => party.name);
  const otherParty = Boolean(partyRoles && partyCode && !partyRoles.includes(partyCode));
  const conditions = facts.map((fact) => registry.fact(fact)?.label ?? fact);
  const notes = [
    otherParty && forParties.length ? `Chỉ áp dụng khi bạn là ${forParties.join(' hoặc ')}.` : '',
    !partyCode && (partyRoles || requiresUserParty) ? NEUTRAL_NOTE : '',
  ].filter(Boolean);
  return {
    code: check.code,
    group: check.group,
    failedLabel: FAILED_CHECK_LABELS[check.group],
    title: check.title,
    question: check.question,
    whyItMatters: check.whyItMatters,
    basis: basisView(check.basis),
    threshold: thresholdOf(check, fields, registry),
    conditions,
    applies: otherParty ? 'other_party' : conditions.length ? 'conditional' : 'yes',
    notes,
    ...(industry && check.appliesTo.industries?.length ? { industry: { code: industry, name: industryName(industry) } } : {}),
  };
}

function companyCriterionView(rule: PolicyRule, fieldOf: (key: string) => CriteriaSetField | undefined, parties: Party[], partyCode: string | undefined): CriterionView {
  const field = rule.test.field ? fieldOf(rule.test.field) : undefined;
  const partyName = parties.find((party) => party.code === rule.party)?.name ?? rule.party;
  const otherParty = Boolean(rule.party && partyCode && rule.party !== partyCode);
  const conditions = rule.party && !partyCode ? [`Bạn là ${partyName}`] : [];
  const { kind, limit } = rule.test;
  return {
    code: rule.code,
    group: 'policy',
    failedLabel: FAILED_CHECK_LABELS.policy,
    title: rule.title,
    whyItMatters: rule.reason ?? COMPANY_WHY,
    basis: { kind: 'company', label: COMPANY_BASIS_LABEL, statement: rule.reason ?? rule.title, legalRefs: [] },
    threshold:
      (kind === 'at_most' || kind === 'at_least') && limit !== undefined
        ? { kind, field: field?.label ?? rule.test.field ?? '', unit: (field && UNIT_SUFFIX[field.kind]) ?? '', limit }
        : undefined,
    conditions,
    applies: otherParty ? 'other_party' : conditions.length ? 'conditional' : 'yes',
    notes: otherParty && partyName ? [`Chỉ áp dụng khi bạn là ${partyName}.`] : [],
  };
}

export async function describeCriteria(
  contractType: string,
  partyCode?: string | null,
  policyRules: PolicyRule[] = [],
  industry: string | null = null,
) {
  if (industry && !isIndustryCode(industry)) throw AppError.badRequest(`Ngành không có trong danh mục: ${industry}`);
  const [profile, registry] = await Promise.all([resolveContractProfile(contractType), getActiveCriteriaSet()]);
  const parties = profile.parties.map((party) => ({ code: party.code, name: party.name }));
  const party = partyCode ? parties.find((item) => item.code === partyCode) : undefined;
  if (partyCode && !party) throw AppError.badRequest(`Bên không thuộc loại hợp đồng ${profile.name}: ${partyCode}`);
  const expected = new Set<string>(profile.clauseCategories);

  const topics = registry.clauseCriteriaSets.flatMap((criteriaSet) => {
    const checks = applicableChecks(criteriaSet.checks, profile.code, industry);
    if (!checks.length) return [];
    const always = criteriaSet.clauseTypes.some((type) => expected.has(type));
    return [
      {
        topic: criteriaSet.title,
        scope: always ? 'always' : 'when_clause_present',
        clauseTypes: getTaxonomyByCodes(criteriaSet.clauseTypes).map((entry) => ({ code: entry.code, name: entry.name })),
        criteria: checks.map((check) => criterionView(check, criteriaSet.fields, registry, parties, party?.code, industry)),
      },
    ];
  });
  const contractCriteriaSet = registry.getContractCriteriaSet(profile.code);
  const contractChecks = contractCriteriaSet ? applicableChecks(contractCriteriaSet.checks, profile.code, industry) : [];
  if (contractCriteriaSet && contractChecks.length) {
    topics.push({
      topic: contractCriteriaSet.title,
      scope: 'always',
      clauseTypes: [],
      criteria: contractChecks.map((check) => criterionView(check, contractCriteriaSet.fields, registry, parties, party?.code, industry)),
    });
  }
  if (policyRules.length) {
    const allFields = [...registry.clauseCriteriaSets, ...(contractCriteriaSet ? [contractCriteriaSet] : [])].flatMap((criteriaSet) => criteriaSet.fields);
    topics.push({
      topic: COMPANY_TOPIC,
      scope: 'always',
      clauseTypes: [],
      criteria: policyRules.map((rule) =>
        companyCriterionView(rule, (key) => allFields.find((item) => item.key === key), parties, party?.code),
      ),
    });
  }
  topics.push({
    topic: DOCUMENT_TOPIC,
    scope: 'always',
    clauseTypes: [],
    criteria: Object.values(DOCUMENT_CHECKS).map(
      (check): CriterionView => ({
        code: check.code,
        group: check.group,
        failedLabel: FAILED_CHECK_LABELS[check.group],
        title: check.title,
        question: check.question,
        whyItMatters: check.whyItMatters,
        basis: basisView(check.basis),
        threshold: undefined,
        conditions: [],
        applies: 'yes',
        notes: [],
      }),
    ),
  });

  const all = topics.flatMap((topic) => topic.criteria);
  const sometimes = new Set(topics.filter((topic) => topic.scope === 'when_clause_present').flatMap((topic) => topic.criteria));
  return {
    contractType: { code: profile.code, name: profile.name },
    industry: industry ? { code: industry, name: industryName(industry) } : null,
    party: party ?? null,
    parties,
    criteriaSetVersion: registry.version,
    summary: {
      total: all.length,
      applicable: all.filter((item) => item.applies === 'yes' && !sometimes.has(item)).length,
      conditional: all.filter((item) => item.applies === 'conditional' || (item.applies === 'yes' && sometimes.has(item))).length,
      otherParty: all.filter((item) => item.applies === 'other_party').length,
    },
    requiredContent: (contractCriteriaSet?.requiredContent ?? []).map((item) => ({
      legalRef: articleText(item.ref),
      content: item.content,
      binding: item.binding,
      checks: item.checks,
      notChecked: item.notChecked,
    })),
    topics,
  };
}

export async function getReviewScope(orgId: string, contractId: string) {
  const contract = await ContractModel.findOne({ _id: contractId, orgId }).select('type ourParty ownerType orgId industry');
  if (!contract) throw AppError.notFound('Không tìm thấy hợp đồng.');
  if (!contract.type) {
    throw AppError.conflict('Vui lòng xác nhận loại hợp đồng trước khi rà soát.', 'CONTRACT_NOT_CONFIRMED');
  }
  const policy = contract.ownerType === 'organization' ? await loadPolicySnapshot(orgId, contract.type) : undefined;
  return describeCriteria(contract.type, contract.ourParty, policy?.rules, await resolveIndustryCode(contract));
}

const OUTCOME_KEYS = {
  passed: 'passed',
  failed: 'failed',
  not_applicable: 'notApplicable',
  not_checked: 'notChecked',
  unverified: 'unverified',
} as const;

export async function getReviewCriteria(orgId: string, reviewId: string) {
  const review = await ReviewModel.findOne({ _id: reviewId, orgId }).select('+criteria status').lean();
  if (!review) throw AppError.notFound('Không tìm thấy yêu cầu rà soát.');
  const criteria = (review.criteria ?? []) as CriterionResult[];
  const clauses = criteria.length
    ? await ClauseModel.find({ reviewId: review._id }).select('index title').lean()
    : [];
  const titleOf = new Map(clauses.map((clause) => [clause.index, clause.title ?? undefined]));

  const summary = { total: criteria.length, passed: 0, failed: 0, notApplicable: 0, notChecked: 0, unverified: 0 };
  const topics: { topic: string; criteria: (CriterionResult & { clauseTitle?: string })[] }[] = [];
  for (const item of criteria) {
    summary[OUTCOME_KEYS[item.outcome]] += 1;
    let topic = topics.find((entry) => entry.topic === item.topic);
    if (!topic) topics.push((topic = { topic: item.topic, criteria: [] }));
    topic.criteria.push({
      ...item,
      clauseTitle: item.clauseIndex === undefined || item.clauseIndex === null ? undefined : titleOf.get(item.clauseIndex),
    });
  }
  return {
    reviewId: review._id.toString(),
    status: review.status,
    available: criteria.length > 0,
    summary,
    topics,
  };
}
