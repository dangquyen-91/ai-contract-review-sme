import { AppError } from '../../errors/AppError';
import { ClauseModel } from '../../models/clause.model';
import { ContractModel } from '../../models/contract.model';
import { ReviewModel } from '../../models/review.model';
import { getTaxonomyByCodes } from '../analysis/clauseTypeTaxonomy.service';
import { resolveContractProfile } from '../contract/contractProfile.service';
import { LEGAL_SOURCE_CATALOG } from '../legal/legalSourceCatalog.data';
import { DOCUMENT_CHECKS } from './documentChecks.data';
import { applicableChecks } from './playbook.service';
import { UNIT_SUFFIX } from './playbookEvaluation.service';
import type { PlaybookRegistry } from './playbookRegistry';
import { getActivePlaybook } from './playbookRelease.service';
import {
  BASIS_LABELS,
  CheckBasis,
  FAILED_CHECK_LABELS,
  IssueGroup,
  LegalArticleRef,
  PlaybookCheck,
  PlaybookField,
} from './playbookSchema';
import { CriterionResult, DOCUMENT_TOPIC } from './reviewCriteria';

type Party = { code: string; name: string };

const NEUTRAL_NOTE = 'Chưa chọn bên của bạn trong hợp đồng, nên kết luận được nêu chung cho cả hai bên.';

const lowerFirst = (text: string) => text.charAt(0).toLocaleLowerCase('vi') + text.slice(1);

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

function basisView(basis: CheckBasis) {
  const refs = basis.kind === 'law' ? basis.articles : (basis.references ?? []);
  return {
    kind: basis.kind,
    label: BASIS_LABELS[basis.kind],
    statement: basis.statement,
    legalRefs: [...new Set(refs.map(articleText))],
  };
}

function thresholdOf(check: PlaybookCheck, fields: PlaybookField[], registry: PlaybookRegistry) {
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
  basis: ReturnType<typeof basisView>;
  threshold?: ReturnType<typeof thresholdOf>;
  conditions: string[];
  applies: 'yes' | 'conditional' | 'other_party';
  notes: string[];
}

function criterionView(
  check: PlaybookCheck,
  fields: PlaybookField[],
  registry: PlaybookRegistry,
  parties: Party[],
  partyCode: string | undefined,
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
  };
}

export async function describeCriteria(contractType: string, partyCode?: string | null) {
  const [profile, registry] = await Promise.all([resolveContractProfile(contractType), getActivePlaybook()]);
  const parties = profile.parties.map((party) => ({ code: party.code, name: party.name }));
  const party = partyCode ? parties.find((item) => item.code === partyCode) : undefined;
  if (partyCode && !party) throw AppError.badRequest(`Bên không thuộc loại hợp đồng ${profile.name}: ${partyCode}`);
  const expected = new Set<string>(profile.clauseCategories);

  const topics = registry.clausePlaybooks.flatMap((playbook) => {
    const checks = applicableChecks(playbook.checks, profile.code);
    if (!checks.length) return [];
    const always = playbook.clauseTypes.some((type) => expected.has(type));
    return [
      {
        topic: playbook.title,
        scope: always ? 'always' : 'when_clause_present',
        clauseTypes: getTaxonomyByCodes(playbook.clauseTypes).map((entry) => ({ code: entry.code, name: entry.name })),
        criteria: checks.map((check) => criterionView(check, playbook.fields, registry, parties, party?.code)),
      },
    ];
  });
  const contractPlaybook = registry.getContractPlaybook(profile.code);
  const contractChecks = contractPlaybook ? applicableChecks(contractPlaybook.checks, profile.code) : [];
  if (contractPlaybook && contractChecks.length) {
    topics.push({
      topic: contractPlaybook.title,
      scope: 'always',
      clauseTypes: [],
      criteria: contractChecks.map((check) => criterionView(check, contractPlaybook.fields, registry, parties, party?.code)),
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
    party: party ?? null,
    parties,
    playbookVersion: registry.version,
    summary: {
      total: all.length,
      applicable: all.filter((item) => item.applies === 'yes' && !sometimes.has(item)).length,
      conditional: all.filter((item) => item.applies === 'conditional' || (item.applies === 'yes' && sometimes.has(item))).length,
      otherParty: all.filter((item) => item.applies === 'other_party').length,
    },
    requiredContent: (contractPlaybook?.requiredContent ?? []).map((item) => ({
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
  const contract = await ContractModel.findOne({ _id: contractId, orgId }).select('type ourParty');
  if (!contract) throw AppError.notFound('Không tìm thấy hợp đồng.');
  if (!contract.type) {
    throw AppError.conflict('Vui lòng xác nhận loại hợp đồng trước khi rà soát.', 'CONTRACT_NOT_CONFIRMED');
  }
  return describeCriteria(contract.type, contract.ourParty);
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
