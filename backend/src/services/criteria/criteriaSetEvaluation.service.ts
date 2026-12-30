import type { ClauseCategory } from '../../models/clauseTypeTaxonomy.model';
import { DOCUMENT_CHECKS, DocumentCheck, VAGUE_TERMS } from './documentChecks.data';
import { DocumentFinding, runDocumentChecks } from './documentChecks.service';
import type { PolicyRule } from './companyPolicy.service';
import {
  ArticleRefResult,
  ArticleRefStatus,
  applicableChecks,
  criteriaSetArticleRefs,
  policyFieldKeys,
  verifyCriteriaSetArticleRefs,
} from './criteriaSet.service';
import {
  ContractEvidence,
  EvidenceClause,
  FactEvidence,
  FieldEvidence,
} from './criteriaSetEvidence.service';
import {
  CheckBasis,
  CheckTest,
  ContractFact,
  FAILED_CHECK_LABELS,
  FieldCondition,
  FieldKind,
  IssueGroup,
  LegalArticleRef,
  LimitTier,
  NOT_CHECKED_LABEL,
  NUMERIC_FIELD_KINDS,
  CriteriaSetCheck,
  CriteriaSetField,
  UNVERIFIED_COMPLIANCE_LABEL,
} from './criteriaSetSchema';
import type { CriteriaSetRegistry } from './criteriaSetRegistry';
import { foldForMatch } from './quoteMatching';

export type CheckOutcome = 'passed' | 'failed' | 'not_applicable' | 'not_checked' | 'unverified';

export type ResultBasis = CheckBasis | { kind: 'company'; statement: string };

export const COMPANY_TOPIC = 'Chính sách công ty';

export interface VerifiedArticle {
  ref: LegalArticleRef;
  status: ArticleRefStatus;
  chunkId?: string;
}

export interface CheckResult {
  code: string;
  group: IssueGroup;
  topic: string;
  title: string;
  outcome: CheckOutcome;
  label?: string;
  clauseIndex?: number;
  neutral?: boolean;
  observed?: string | number | boolean;
  limit?: number;
  vagueTerm?: string;
  reason?: string;
  evidence: FieldEvidence[];
  fields: Record<string, FieldInfo>;
  conditions?: FieldCondition[];
  limitKind?: 'at_most' | 'at_least';
  facts: FactEvidence[];
  basis: ResultBasis;
  expectedClauseType?: ClauseCategory;
  legalArticles: VerifiedArticle[];
  fallback?: { statement: string; article: VerifiedArticle };
  noVerifiedLegalBasis?: boolean;
  question?: string;
  whyItMatters: string;
  suggestion?: string;
  replacesRule?: string;
  industry?: string;
}

export interface FieldInfo {
  label: string;
  unit: string;
}

export interface DocumentCheckResult extends DocumentFinding {
  title: string;
  label: string;
  check: DocumentCheck;
}

export interface EvaluationCoverage {
  checks: number;
  passed: number;
  failed: number;
  notApplicable: number;
  notChecked: number;
  unverified: number;
  clauseTypesWithoutCriteriaSet: ClauseCategory[];
}

export interface CriteriaSetEvaluation {
  results: CheckResult[];
  documentFindings: DocumentCheckResult[];
  coverage: EvaluationCoverage;
}

export interface EvaluateInput {
  contractType: string;
  industry: string | undefined;
  userParty?: string;
  clauses: EvidenceClause[];
  evidence: ContractEvidence;
  criteriaSet: CriteriaSetRegistry;
  policyRules?: PolicyRule[];
}

type RawStatus = 'pass' | 'fail' | 'na' | 'unknown';

interface RawResult {
  status: RawStatus;
  used: FieldEvidence[];
  observed?: string | number | boolean;
  limit?: number;
  vagueTerm?: string;
  reason?: string;
}

const TEXT_KINDS = new Set(['text', 'date_or_event', 'party']);
const foldedVague = VAGUE_TERMS.map((term) => ({ term, folded: foldForMatch(term) }));
export const UNIT_SUFFIX: Partial<Record<FieldKind, string>> = {
  percent: '%',
  interest_rate: '%/năm',
  months: ' tháng',
  days: ' ngày',
  hours: ' giờ',
};
const UNCERTAIN_REASON = 'Không xác minh được thông tin trích từ hợp đồng.';
const OTHER_PARTY_REASON = 'Tiêu chí này dành cho bên còn lại của hợp đồng.';
const NO_PARTY_REASON = 'Chưa chọn bên của bạn trong hợp đồng nên chưa áp dụng tiêu chí dành riêng cho một bên.';
const FIELD_NOT_READ_REASON = 'Thông tin này không còn được hệ thống đọc cho loại hợp đồng này.';
const COMPANY_WHY = 'Công ty đã đặt tiêu chí này làm chuẩn nội bộ cho hợp đồng loại này.';
const lowerFirst = (text: string) => text.charAt(0).toLocaleLowerCase('vi') + text.slice(1);

function vagueTermIn(value: string): string | undefined {
  const folded = ` ${foldForMatch(value)} `;
  return foldedVague.find((entry) => folded.includes(` ${entry.folded} `))?.term;
}

type FactLookup = (fact: ContractFact) => boolean | 'unknown';

function conditionHolds(condition: FieldCondition, evidence: FieldEvidence): boolean | 'unknown' {
  if (evidence.state === 'uncertain') return 'unknown';
  switch (condition.op) {
    case 'not_stated':
      return evidence.state === 'absent' || (evidence.state === 'stated' && evidence.value === false);
    case 'is_true':
      return evidence.state === 'stated' && evidence.value === true;
    case 'greater_than':
      return evidence.state === 'stated' && typeof evidence.value === 'number' && evidence.value > condition.value;
    case 'less_than':
      return evidence.state === 'stated' && typeof evidence.value === 'number' && evidence.value < condition.value;
  }
}

function numericValue(evidence: FieldEvidence): number | 'absent' | 'unknown' {
  if (evidence.state === 'uncertain') return 'unknown';
  if (evidence.state !== 'stated' || typeof evidence.value !== 'number') return 'absent';
  return evidence.value;
}

function runTest(
  test: CheckTest,
  fieldOf: (key: string) => FieldEvidence,
  definitionOf: (key: string) => CriteriaSetField | undefined,
  factOf: FactLookup,
  factLabel: (fact: ContractFact) => string,
  presentClauseTypes: Set<ClauseCategory>,
  evidence: ContractEvidence,
): RawResult {
  switch (test.kind) {
    case 'stated': {
      const field = fieldOf(test.field);
      if (field.state === 'uncertain') return { status: 'unknown', used: [field], reason: UNCERTAIN_REASON };
      if (field.state === 'absent') return { status: 'fail', used: [field] };
      if (field.state === 'deferred') return { status: 'pass', used: [field], observed: field.value };
      const kind = definitionOf(test.field)?.kind;
      const vague =
        kind && TEXT_KINDS.has(kind) ? (vagueTermIn(String(field.value ?? '')) ?? vagueTermIn(field.quote ?? '')) : undefined;
      return vague ? { status: 'fail', used: [field], observed: field.value, vagueTerm: vague } : { status: 'pass', used: [field], observed: field.value };
    }
    case 'all_stated': {
      const used = test.fields.map(fieldOf);
      if (used.some((field) => field.state === 'absent')) return { status: 'fail', used };
      if (used.some((field) => field.state === 'uncertain')) return { status: 'unknown', used, reason: UNCERTAIN_REASON };
      return { status: 'pass', used };
    }
    case 'at_most':
    case 'at_least': {
      const field = fieldOf(test.field);
      const value = numericValue(field);
      if (value === 'unknown') return { status: 'unknown', used: [field], reason: UNCERTAIN_REASON };
      if (value === 'absent') return { status: 'na', used: [field] };
      const exceeded = test.kind === 'at_most' ? value > test.limit : value < test.limit;
      return { status: exceeded ? 'fail' : 'pass', used: [field], observed: value, limit: test.limit };
    }
    case 'at_most_tiered':
    case 'at_least_tiered': {
      const field = fieldOf(test.field);
      const value = numericValue(field);
      if (value === 'unknown') return { status: 'unknown', used: [field], reason: UNCERTAIN_REASON };
      if (value === 'absent') return { status: 'na', used: [field] };
      const atMost = test.kind === 'at_most_tiered';
      const breaches = (limit: number) => (atMost ? value > limit : value < limit);
      if (test.absoluteLimit !== undefined && breaches(test.absoluteLimit)) {
        return { status: 'fail', used: [field], observed: value, limit: test.absoluteLimit };
      }
      const possible: LimitTier[] = [];
      for (const tier of test.tiers) {
        const states = tier.facts.map(factOf);
        if (states.every((state) => state === true)) {
          return { status: breaches(tier.limit) ? 'fail' : 'pass', used: [field], observed: value, limit: tier.limit };
        }
        if (!states.includes(false)) possible.push(tier);
      }
      const limits = possible.map((tier) => tier.limit);
      if (possible.length === 0 || !breaches(atMost ? Math.min(...limits) : Math.max(...limits))) {
        return { status: 'pass', used: [field], observed: value, limit: test.absoluteLimit };
      }
      const unit = UNIT_SUFFIX[definitionOf(test.field)?.kind ?? 'text'] ?? '';
      const tiers = possible
        .map((tier) => `${tier.limit.toLocaleString('vi-VN')}${unit} nếu ${tier.facts.map((fact) => lowerFirst(factLabel(fact))).join(' và ')}`)
        .join('; ');
      return {
        status: 'unknown',
        used: [field],
        observed: value,
        reason: `Hợp đồng ghi ${value.toLocaleString('vi-VN')}${unit}. Mức tối ${atMost ? 'đa' : 'thiểu'} tuỳ trường hợp: ${tiers}. Hợp đồng chưa cho biết trường hợp nào áp dụng.`,
      };
    }
    case 'fails_when_all': {
      const used = test.conditions.map((condition) => fieldOf(condition.field));
      const states = test.conditions.map((condition, i) => conditionHolds(condition, used[i]));
      if (states.includes(false)) return { status: 'pass', used };
      if (states.includes('unknown')) return { status: 'unknown', used, reason: UNCERTAIN_REASON };
      return { status: 'fail', used };
    }
    case 'clause_present': {
      const covered = presentClauseTypes.has(test.clauseType) || Boolean(evidence.clauseCoverage[test.clauseType]);
      return { status: covered ? 'pass' : 'fail', used: [] };
    }
  }
}

const refKey = (ref: LegalArticleRef) => `${ref.sourceCode}:${ref.article}:${ref.clause ?? ''}:${ref.verifyText}`;

function labelFor(group: IssueGroup, outcome: CheckOutcome) {
  if (outcome === 'failed') return FAILED_CHECK_LABELS[group];
  if (outcome === 'unverified') return UNVERIFIED_COMPLIANCE_LABEL;
  if (outcome === 'not_checked') return NOT_CHECKED_LABEL;
  return undefined;
}

interface CheckContext {
  topic: string;
  contractType: string;
  industry: string | undefined;
  userParty?: string;
  fieldOf: (key: string) => FieldEvidence;
  definitionOf: (key: string) => CriteriaSetField | undefined;
  defaultClauseIndex?: number;
  evidence: ContractEvidence;
  presentClauseTypes: Set<ClauseCategory>;
  articleStatus: Map<string, ArticleRefResult>;
  factLabel: (fact: ContractFact) => string;
}

function evaluateCheck(check: CriteriaSetCheck, ctx: CheckContext): CheckResult {
  const factOf: FactLookup = (fact) => {
    const value = ctx.evidence.facts[fact]?.value;
    return value === undefined ? 'unknown' : value;
  };
  const verified = (ref: LegalArticleRef): VerifiedArticle => {
    const found = ctx.articleStatus.get(refKey(ref));
    return { ref, status: found?.status ?? 'source_unavailable', chunkId: found?.chunkId };
  };
  const base: Omit<CheckResult, 'outcome'> = {
    code: check.code,
    group: check.group,
    topic: ctx.topic,
    title: check.title,
    evidence: [],
    fields: {},
    facts: [],
    basis: check.basis,
    legalArticles: [],
    question: check.question,
    whyItMatters: check.whyItMatters,
    suggestion: check.suggestion,
    replacesRule: check.replacesRule,
    industry: check.appliesTo.industries?.length ? ctx.industry : undefined,
  };

  const { partyRoles, requiresUserParty, facts = [] } = check.appliesTo;
  if (partyRoles && ctx.userParty && !partyRoles.includes(ctx.userParty)) {
    return { ...base, outcome: 'not_applicable', reason: OTHER_PARTY_REASON };
  }
  const neutral = Boolean((partyRoles || requiresUserParty) && !ctx.userParty) || undefined;

  const raw = runTest(check.test, ctx.fieldOf, ctx.definitionOf, factOf, ctx.factLabel, ctx.presentClauseTypes, ctx.evidence);
  let outcome: CheckOutcome =
    raw.status === 'pass' ? 'passed' : raw.status === 'na' ? 'not_applicable' : raw.status === 'unknown' ? 'not_checked' : 'failed';
  let reason = raw.reason;
  if (outcome === 'not_checked' && check.group === 'compliance' && raw.observed !== undefined) outcome = 'unverified';
  if (outcome === 'not_applicable' && !reason) {
    const field = raw.used[0];
    reason = `Hợp đồng không ghi ${lowerFirst(ctx.definitionOf(field?.key ?? '')?.label ?? 'thông tin này')}, nên không có giá trị để đối chiếu.`;
  }

  const factEvidence = facts.map((fact) => ctx.evidence.facts[fact] ?? { fact, value: 'unknown' as const });
  if (outcome === 'failed' && facts.length > 0) {
    const states = facts.map(factOf);
    if (states.includes(false)) {
      outcome = 'not_applicable';
      reason = `Hợp đồng không thuộc trường hợp: ${facts.filter((fact) => factOf(fact) === false).map((fact) => lowerFirst(ctx.factLabel(fact))).join('; ')}.`;
    } else if (states.includes('unknown')) {
      outcome = check.group === 'compliance' ? 'unverified' : 'not_checked';
      reason = `Chưa xác định được: ${factEvidence.filter((f) => f.value === 'unknown').map((f) => f.fact).join(', ')}.`;
    }
  }

  const lawArticles = check.basis.kind === 'law' ? check.basis.articles.map(verified) : [];
  if (outcome === 'failed' && check.group === 'compliance' && lawArticles.some((article) => article.status !== 'verified')) {
    outcome = 'unverified';
    reason = 'Điều luật làm căn cứ chưa xác minh được trong kho luật.';
  }
  const references = check.basis.kind === 'law' ? [] : (check.basis.references ?? []).map(verified).filter((a) => a.status === 'verified');

  const anchor = raw.used.find((field) => field.clauseIndex !== undefined)?.clauseIndex ?? ctx.defaultClauseIndex;
  const result: CheckResult = {
    ...base,
    outcome,
    label: labelFor(check.group, outcome),
    clauseIndex: check.test.kind === 'clause_present' ? ctx.evidence.clauseCoverage[check.test.clauseType]?.clauseIndex : anchor,
    neutral: outcome === 'failed' ? neutral : undefined,
    observed: raw.observed,
    limit: raw.limit,
    vagueTerm: raw.vagueTerm,
    reason,
    evidence: raw.used,
    fields: Object.fromEntries(
      raw.used.map((field) => {
        const definition = ctx.definitionOf(field.key);
        return [field.key, { label: definition?.label ?? field.key, unit: (definition && UNIT_SUFFIX[definition.kind]) ?? '' }];
      }),
    ),
    conditions: check.test.kind === 'fails_when_all' ? check.test.conditions : undefined,
    limitKind:
      check.test.kind === 'at_least' || check.test.kind === 'at_least_tiered' ? 'at_least' : raw.limit !== undefined ? 'at_most' : undefined,
    facts: factEvidence,
    legalArticles: [...lawArticles, ...references],
  };

  if (outcome === 'failed' && check.group !== 'compliance') {
    const fallback = (check.fallbackRules ?? []).find(
      (rule) =>
        rule.contractTypes.includes(ctx.contractType) &&
        (rule.facts ?? []).every((fact) => factOf(fact) === true) &&
        verified(rule.article).status === 'verified',
    );
    if (fallback) result.fallback = { statement: fallback.statement, article: verified(fallback.article) };
    else if (check.basis.kind !== 'law' && references.length === 0) result.noVerifiedLegalBasis = true;
  }
  return result;
}

interface PolicySource {
  topic: string;
  fields: Record<string, FieldEvidence>;
  definitions: CriteriaSetField[];
  usedKeys: Set<string>;
  collected: boolean;
}

interface PolicyContext {
  userParty?: string;
  sources: PolicySource[];
  evidence: ContractEvidence;
  presentClauseTypes: Set<ClauseCategory>;
  factLabel: (fact: ContractFact) => string;
}

type PolicyCheckTest = Extract<CheckTest, { kind: PolicyRule['test']['kind'] | 'fails_when_all' }>;

function policyTestOf(rule: PolicyRule): PolicyCheckTest | undefined {
  const { kind, field, limit, clauseType } = rule.test;
  if (kind === 'clause_present') return clauseType ? { kind, clauseType: clauseType as ClauseCategory } : undefined;
  if (!field) return undefined;
  if (kind === 'stated') return { kind, field };
  if (kind === 'is_true') return { kind: 'fails_when_all', conditions: [{ field, op: 'not_stated' }] };
  if (kind === 'is_false') return { kind: 'fails_when_all', conditions: [{ field, op: 'is_true' }] };
  return limit === undefined ? undefined : { kind, field, limit };
}

function evaluatePolicyRule(rule: PolicyRule, ctx: PolicyContext): CheckResult {
  const base: Omit<CheckResult, 'outcome'> = {
    code: rule.code,
    group: 'policy',
    topic: COMPANY_TOPIC,
    title: rule.title,
    evidence: [],
    fields: {},
    facts: [],
    basis: { kind: 'company', statement: rule.reason ?? rule.title },
    legalArticles: [],
    whyItMatters: rule.reason ?? COMPANY_WHY,
  };
  const notChecked = (reason: string): CheckResult => ({ ...base, outcome: 'not_checked', label: NOT_CHECKED_LABEL, reason });
  if (rule.party && !ctx.userParty) return { ...base, outcome: 'not_applicable', reason: NO_PARTY_REASON };
  if (rule.party && rule.party !== ctx.userParty) return { ...base, outcome: 'not_applicable', reason: OTHER_PARTY_REASON };
  const test = policyTestOf(rule);
  if (!test) return notChecked('Tiêu chí công ty thiếu thông tin cần để đối chiếu.');

  let source: PolicySource | undefined;
  if (rule.test.field) {
    const field = rule.test.field;
    const owners = ctx.sources.filter((item) => item.usedKeys.has(field));
    if (owners.length === 0) return notChecked(FIELD_NOT_READ_REASON);
    source = owners.find((item) => item.collected);
    if (!source) {
      return notChecked(`Hợp đồng không có điều khoản về ${lowerFirst(owners[0].topic)} nên hệ thống chưa đọc thông tin này.`);
    }
  }
  const fieldOf = (key: string) => source?.fields[key] ?? { key, state: 'absent' as const };
  const definitionOf = (key: string) => source?.definitions.find((field) => field.key === key);
  const raw = runTest(test, fieldOf, definitionOf, () => 'unknown', ctx.factLabel, ctx.presentClauseTypes, ctx.evidence);
  const outcome: CheckOutcome =
    raw.status === 'pass' ? 'passed' : raw.status === 'na' ? 'not_applicable' : raw.status === 'unknown' ? 'not_checked' : 'failed';
  let reason = raw.reason;
  if (outcome === 'not_applicable' && !reason) {
    reason = `Hợp đồng không ghi ${lowerFirst(definitionOf(raw.used[0]?.key ?? '')?.label ?? 'thông tin này')}, nên không có giá trị để đối chiếu.`;
  }
  return {
    ...base,
    outcome,
    label: labelFor('policy', outcome),
    clauseIndex:
      test.kind === 'clause_present'
        ? ctx.evidence.clauseCoverage[test.clauseType]?.clauseIndex
        : raw.used.find((field) => field.clauseIndex !== undefined)?.clauseIndex,
    observed: raw.observed,
    limit: raw.limit,
    vagueTerm: raw.vagueTerm,
    reason,
    evidence: raw.used,
    fields: Object.fromEntries(
      raw.used.map((field) => {
        const definition = definitionOf(field.key);
        return [field.key, { label: definition?.label ?? field.key, unit: (definition && UNIT_SUFFIX[definition.kind]) ?? '' }];
      }),
    ),
    conditions: test.kind === 'fails_when_all' ? test.conditions : undefined,
    limitKind: test.kind === 'at_least' ? 'at_least' : test.kind === 'at_most' ? 'at_most' : undefined,
    expectedClauseType: test.kind === 'clause_present' ? test.clauseType : undefined,
  };
}

function policySources(
  criteriaSet: CriteriaSetRegistry,
  contractType: string,
  industry: string | undefined,
  evidence: ContractEvidence,
): PolicySource[] {
  const contractCriteriaSet = criteriaSet.getContractCriteriaSet(contractType);
  return [
    ...criteriaSet.clauseCriteriaSets.map((clauseCriteriaSet) => {
      const collected = evidence.criteriaSets.find((group) => group.criteriaSet === clauseCriteriaSet);
      return {
        topic: clauseCriteriaSet.title,
        fields: collected?.fields ?? {},
        definitions: clauseCriteriaSet.fields,
        usedKeys: policyFieldKeys(clauseCriteriaSet, contractType, industry),
        collected: Boolean(collected),
      };
    }),
    ...(contractCriteriaSet
      ? [
          {
            topic: contractCriteriaSet.title,
            fields: evidence.contractFields,
            definitions: contractCriteriaSet.fields,
            usedKeys: policyFieldKeys(contractCriteriaSet, contractType, industry),
            collected: true,
          },
        ]
      : []),
  ];
}

export function policyCoverageTopics(rules: PolicyRule[] | undefined, topicOf: (clauseType: string) => string) {
  return (rules ?? []).flatMap((rule) =>
    rule.test.kind === 'clause_present' && rule.test.clauseType
      ? [{ clauseType: rule.test.clauseType as ClauseCategory, topic: topicOf(rule.test.clauseType) }]
      : [],
  );
}

function overlaps(a: { startOffset?: number; endOffset?: number }, b: { startOffset: number; endOffset: number }) {
  return a.startOffset !== undefined && a.endOffset !== undefined && a.startOffset < b.endOffset && b.startOffset < a.endOffset;
}

export async function evaluateContract({
  contractType,
  industry,
  userParty,
  clauses,
  evidence,
  criteriaSet,
  policyRules,
}: EvaluateInput): Promise<CriteriaSetEvaluation> {
  const presentClauseTypes = new Set(clauses.flatMap((clause) => clause.clauseTypes));
  const contractCriteriaSet = criteriaSet.getContractCriteriaSet(contractType);
  const factLabel = (fact: ContractFact) => criteriaSet.fact(fact)?.label ?? fact;

  const units = [
    ...evidence.criteriaSets.map((group) => ({
      topic: group.criteriaSet.title,
      checks: applicableChecks(group.criteriaSet.checks, contractType, industry),
      fields: group.fields,
      definitions: group.criteriaSet.fields,
      defaultClauseIndex: group.clauseIndexes[0],
    })),
    ...(contractCriteriaSet
      ? [
          {
            topic: contractCriteriaSet.title,
            checks: applicableChecks(contractCriteriaSet.checks, contractType, industry),
            fields: evidence.contractFields,
            definitions: contractCriteriaSet.fields,
            defaultClauseIndex: undefined,
          },
        ]
      : []),
  ];

  const statuses = await verifyCriteriaSetArticleRefs(criteriaSetArticleRefs(units.flatMap((unit) => unit.checks)));
  const articleStatus = new Map(statuses.map((result) => [refKey(result.ref), result]));

  const criteriaSetResults = units.flatMap((unit) =>
    unit.checks.map((check) =>
      evaluateCheck(check, {
        topic: unit.topic,
        contractType,
        industry,
        userParty,
        fieldOf: (key) => unit.fields[key] ?? { key, state: 'absent' },
        definitionOf: (key) => unit.definitions.find((field) => field.key === key),
        defaultClauseIndex: unit.defaultClauseIndex,
        evidence,
        presentClauseTypes,
        articleStatus,
        factLabel,
      }),
    ),
  );
  const companyRules = (policyRules ?? []).filter((rule) => rule.contractType === contractType);
  const sources = companyRules.length ? policySources(criteriaSet, contractType, industry, evidence) : [];
  const results = [
    ...criteriaSetResults,
    ...companyRules.map((rule) => evaluatePolicyRule(rule, { userParty, sources, evidence, presentClauseTypes, factLabel })),
  ];

  const conflictFields = evidence.criteriaSets.flatMap((group) =>
    group.criteriaSet.fields.flatMap((field) => {
      const found = group.fields[field.key];
      const comparable = field.kind === 'boolean' || NUMERIC_FIELD_KINDS.includes(field.kind);
      return comparable && found?.conflicts?.length ? [{ label: field.label, evidence: found }] : [];
    }),
  );
  const vagueFailures = results.filter((result) => result.vagueTerm).flatMap((result) => result.evidence);
  const documentFindings = runDocumentChecks(clauses, conflictFields)
    .filter((finding) => finding.code !== 'VB-05' || !vagueFailures.some((evidenceItem) => overlaps(evidenceItem, finding)))
    .map((finding) => ({
      ...finding,
      title: DOCUMENT_CHECKS[finding.code].title,
      label: FAILED_CHECK_LABELS[DOCUMENT_CHECKS[finding.code].group],
      check: DOCUMENT_CHECKS[finding.code],
    }));

  const count = (outcome: CheckOutcome) => results.filter((result) => result.outcome === outcome).length;
  return {
    results,
    documentFindings,
    coverage: {
      checks: results.length,
      passed: count('passed'),
      failed: count('failed'),
      notApplicable: count('not_applicable'),
      notChecked: count('not_checked'),
      unverified: count('unverified'),
      clauseTypesWithoutCriteriaSet: [...presentClauseTypes].filter((type) => type !== 'other' && !criteriaSet.getClauseCriteriaSet(type)),
    },
  };
}
