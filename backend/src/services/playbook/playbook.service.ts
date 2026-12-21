import { Types } from 'mongoose';
import type { ClauseCategory } from '../../models/clauseTypeTaxonomy.model';
import { LegalKnowledgeChunkModel } from '../../models/legalKnowledgeChunk.model';
import { LegalSourceModel } from '../../models/legalSource.model';
import { DEFAULT_INDUSTRIES, DEFAULT_PROFILES } from '../contract/contractProfile.data';
import { inForceSourceFilter } from '../legal/legalSourceAvailability';
import { normalizeLegalPhrase } from './quoteMatching';
import {
  CheckTest,
  ClausePlaybook,
  ContractPlaybook,
  FieldKind,
  LegalArticleRef,
  NUMERIC_FIELD_KINDS,
  PlaybookBundle,
  PlaybookCheck,
  PlaybookField,
} from './playbookSchema';

const CHECK_CODE_PATTERN = /^[A-Z]{2,4}-\d{2}$/;

type FieldNeed = 'any' | 'numeric' | 'boolean';

export function fieldsUsedBy(test: CheckTest): { field: string; need: FieldNeed }[] {
  switch (test.kind) {
    case 'stated':
      return [{ field: test.field, need: 'any' }];
    case 'all_stated':
      return test.fields.map((field) => ({ field, need: 'any' as const }));
    case 'at_most':
    case 'at_least':
    case 'at_most_tiered':
    case 'at_least_tiered':
      return [{ field: test.field, need: 'numeric' }];
    case 'fails_when_all':
      return test.conditions.map((condition) => ({
        field: condition.field,
        need: condition.op === 'is_true' ? 'boolean' : condition.op === 'not_stated' ? 'any' : 'numeric',
      }));
    case 'clause_present':
      return [];
  }
}

function kindFits(kind: FieldKind, need: FieldNeed) {
  if (need === 'numeric') return NUMERIC_FIELD_KINDS.includes(kind);
  if (need === 'boolean') return kind === 'boolean';
  return true;
}

export interface PlaybookProfile {
  code: string;
  clauseCategories: string[];
  parties: { code: string }[];
}

interface CheckScope {
  label: string;
  clauseTypes?: ClauseCategory[];
  contractType?: string;
  fields: Map<string, PlaybookField>;
  profiles: PlaybookProfile[];
  facts: Set<string>;
}

export function factsUsedByCheck(check: PlaybookCheck): string[] {
  return [
    ...(check.appliesTo.facts ?? []),
    ...(check.test.kind === 'at_most_tiered' || check.test.kind === 'at_least_tiered'
      ? check.test.tiers.flatMap((tier) => tier.facts)
      : []),
    ...(check.fallbackRules ?? []).flatMap((rule) => rule.facts ?? []),
  ];
}

function findCheckProblems(check: PlaybookCheck, scope: CheckScope): string[] {
  const at = `${scope.label} ${check.code}`;
  const problems: string[] = [];

  if (!CHECK_CODE_PATTERN.test(check.code)) problems.push(`${at}: code must look like "TT-01"`);
  if (check.group === 'compliance' && check.basis.kind !== 'law') problems.push(`${at}: a compliance check must rest on a law basis`);
  if ((check.group === 'clarity' || check.group === 'balance') && check.basis.kind === 'law') {
    problems.push(`${at}: a ${check.group} check cannot rest on a law basis; use references instead`);
  }

  for (const { field, need } of fieldsUsedBy(check.test)) {
    const definition = scope.fields.get(field);
    if (!definition) problems.push(`${at}: test uses unknown field "${field}"`);
    else if (!kindFits(definition.kind, need)) {
      problems.push(`${at}: field "${field}" of kind ${definition.kind} cannot be tested as ${need}`);
    }
  }
  if (check.test.kind === 'at_most_tiered' || check.test.kind === 'at_least_tiered') {
    const { kind, tiers, absoluteLimit } = check.test;
    if (tiers.length === 0) problems.push(`${at}: ${kind} needs at least one tier`);
    const outside = (limit: number, bound: number) => (kind === 'at_most_tiered' ? limit > bound : limit < bound);
    if (absoluteLimit !== undefined && tiers.some((tier) => outside(tier.limit, absoluteLimit))) {
      problems.push(`${at}: a tier limit is ${kind === 'at_most_tiered' ? 'above' : 'below'} absoluteLimit`);
    }
  }
  if (check.test.kind === 'all_stated' && new Set(check.test.fields).size < 2) {
    problems.push(`${at}: all_stated needs at least two different fields; use stated for one`);
  }
  if (check.test.kind === 'clause_present' && !scope.contractType) {
    problems.push(`${at}: clause_present is only allowed in contract playbooks`);
  }

  const { contractTypes, partyRoles = [], industries = [] } = check.appliesTo;
  if (contractTypes.length === 0) problems.push(`${at}: appliesTo.contractTypes is empty`);
  for (const code of industries) {
    if (!DEFAULT_INDUSTRIES.some((industry) => industry.code === code)) problems.push(`${at}: unknown industry "${code}"`);
  }
  if (scope.contractType && contractTypes.some((code) => code !== scope.contractType)) {
    problems.push(`${at}: a contract playbook check must apply only to "${scope.contractType}"`);
  }
  for (const fact of new Set(factsUsedByCheck(check))) {
    if (!scope.facts.has(fact)) problems.push(`${at}: unknown fact "${fact}"`);
  }

  const profiles = contractTypes.flatMap((code) => {
    const profile = scope.profiles.find((p) => p.code === code);
    if (!profile) {
      problems.push(`${at}: unknown contract type "${code}"`);
      return [];
    }
    if (scope.clauseTypes && !scope.clauseTypes.some((type) => profile.clauseCategories.includes(type))) {
      problems.push(`${at}: contract type "${code}" never has ${scope.clauseTypes.join('/')} clauses`);
    }
    if (check.test.kind === 'clause_present' && !profile.clauseCategories.includes(check.test.clauseType)) {
      problems.push(`${at}: contract type "${code}" never has "${check.test.clauseType}" clauses`);
    }
    return [profile];
  });
  for (const role of partyRoles) {
    if (!profiles.some((profile) => profile.parties.some((party) => party.code === role))) {
      problems.push(`${at}: party role "${role}" belongs to none of its contract types`);
    }
  }

  for (const rule of check.fallbackRules ?? []) {
    const outside = rule.contractTypes.filter((code) => !contractTypes.includes(code));
    if (outside.length > 0) problems.push(`${at}: fallback rule covers contract types outside appliesTo: ${outside.join(', ')}`);
  }
  return problems;
}

function indexFields(label: string, fields: PlaybookField[], problems: string[]) {
  const byKey = new Map<string, PlaybookField>();
  for (const field of fields) {
    if (byKey.has(field.key)) problems.push(`${label}: duplicate field "${field.key}"`);
    byKey.set(field.key, field);
  }
  return byKey;
}

export function findPlaybookProblems(
  { facts: factList, clausePlaybooks, contractPlaybooks }: PlaybookBundle,
  profiles: PlaybookProfile[] = DEFAULT_PROFILES,
): string[] {
  const problems: string[] = [];
  const facts = new Set<string>();
  for (const fact of factList) {
    if (facts.has(fact.code)) problems.push(`fact ${fact.code}: duplicate fact code`);
    facts.add(fact.code);
  }
  const checkCodes = new Set<string>();
  const claimCode = (label: string, code: string) => {
    if (checkCodes.has(code)) problems.push(`${label} ${code}: duplicate check code`);
    checkCodes.add(code);
  };

  const checkFieldScopes = (label: string, fields: PlaybookField[]) => {
    for (const field of fields) {
      for (const code of field.contractTypes ?? []) {
        if (!profiles.some((profile) => profile.code === code)) problems.push(`${label} field ${field.key}: unknown contract type "${code}"`);
      }
    }
  };

  const clauseTypes = new Set<string>();
  for (const playbook of clausePlaybooks) {
    const label = playbook.clauseTypes.join('/');
    if (playbook.clauseTypes.length === 0) problems.push(`${playbook.title}: clauseTypes is empty`);
    for (const type of playbook.clauseTypes) {
      if (clauseTypes.has(type)) problems.push(`${label}: clause type "${type}" has more than one playbook`);
      clauseTypes.add(type);
    }
    const fields = indexFields(label, playbook.fields, problems);
    checkFieldScopes(label, playbook.fields);
    for (const { aspect } of playbook.notApplicable) {
      if (playbook.fields.some((field) => field.aspect === aspect)) {
        problems.push(`${label}: aspect "${aspect}" is marked not applicable but has fields`);
      }
    }
    for (const check of playbook.checks) {
      claimCode(label, check.code);
      problems.push(...findCheckProblems(check, { label, clauseTypes: playbook.clauseTypes, fields, profiles, facts }));
    }
  }

  const contractTypes = new Set<string>();
  for (const playbook of contractPlaybooks) {
    const label = `contract ${playbook.contractType}`;
    if (contractTypes.has(playbook.contractType)) problems.push(`${label}: more than one contract playbook`);
    contractTypes.add(playbook.contractType);
    if (!profiles.some((profile) => profile.code === playbook.contractType)) {
      problems.push(`${label}: unknown contract type`);
    }
    const fields = indexFields(label, playbook.fields, problems);
    checkFieldScopes(label, playbook.fields);
    for (const check of playbook.checks) {
      claimCode(label, check.code);
      problems.push(...findCheckProblems(check, { label, contractType: playbook.contractType, fields, profiles, facts }));
    }
  }

  const checkByCode = new Map(allPlaybookChecks(clausePlaybooks, contractPlaybooks).map((check) => [check.code, check]));
  for (const playbook of contractPlaybooks) {
    problems.push(...findRequiredContentProblems(playbook, checkByCode));
  }
  return problems;
}

const citedRefs = (check: PlaybookCheck) => [
  ...(check.basis.kind === 'law' ? check.basis.articles : (check.basis.references ?? [])),
  ...(check.fallbackRules ?? []).map((rule) => rule.article),
];

function findRequiredContentProblems(playbook: ContractPlaybook, checkByCode: Map<string, PlaybookCheck>): string[] {
  const problems: string[] = [];
  if (playbook.requiredContent.length === 0) problems.push(`contract ${playbook.contractType}: requiredContent is empty`);
  for (const item of playbook.requiredContent) {
    const at = `contract ${playbook.contractType} required content "${item.content}"`;
    if (item.checks.length === 0 && !item.notChecked) problems.push(`${at}: no check covers it and no notChecked reason is given`);
    if (item.checks.length > 0 && item.notChecked) problems.push(`${at}: has checks, so notChecked must be left out`);
    const checks = item.checks.flatMap((code) => {
      const check = checkByCode.get(code);
      if (!check) problems.push(`${at}: unknown check ${code}`);
      else if (check.review.status !== 'approved') problems.push(`${at}: check ${code} is not approved`);
      else if (!check.appliesTo.contractTypes.includes(playbook.contractType)) {
        problems.push(`${at}: check ${code} does not apply to ${playbook.contractType}`);
      } else return [check];
      return [];
    });
    if (item.binding === 'law' && checks.length > 0) {
      const cites = checks.some((check) =>
        citedRefs(check).some((ref) => ref.sourceCode === item.ref.sourceCode && ref.article === item.ref.article),
      );
      if (!cites) problems.push(`${at}: none of its checks cites ${item.ref.sourceCode} Điều ${item.ref.article}`);
    }
  }
  return problems;
}

export const ANY_INDUSTRY = '*';

export function appliesToIndustry(check: PlaybookCheck, industry: string | null | undefined) {
  const { industries } = check.appliesTo;
  return !industries?.length || industry === ANY_INDUSTRY || (Boolean(industry) && industries.includes(industry as string));
}

export function applicableChecks(checks: PlaybookCheck[], contractType: string, industry: string | null | undefined) {
  return checks.filter(
    (check) =>
      check.review.status === 'approved' &&
      check.appliesTo.contractTypes.includes(contractType) &&
      appliesToIndustry(check, industry),
  );
}

export function policyFieldKeys(
  playbook: { fields: PlaybookField[]; checks: PlaybookCheck[] },
  contractType: string,
  industry: string | null | undefined,
) {
  const checks = applicableChecks(playbook.checks, contractType, industry);
  if (checks.length === 0) return new Set<string>();
  const used = new Set(checks.flatMap((check) => fieldsUsedBy(check.test).map((use) => use.field)));
  return new Set(
    playbook.fields.filter((field) => used.has(field.key) || field.contractTypes?.includes(contractType)).map((field) => field.key),
  );
}

export interface IssueCountInput {
  checkGroup?: string | null;
  outcome?: string | null;
}

export function countIssues(findings: IssueCountInput[]) {
  const failedIn = (group: string) =>
    findings.filter((finding) => finding.checkGroup === group && finding.outcome === 'failed').length;
  const counts = {
    violations: failedIn('compliance'),
    unclear: failedIn('clarity'),
    missing: failedIn('completeness'),
    negotiable: failedIn('balance'),
    drafting: failedIn('drafting'),
    policy: failedIn('policy'),
    unverified: findings.filter((finding) => finding.outcome === 'unverified').length,
    referrals: findings.filter((finding) => finding.outcome === 'referral').length,
  };
  return {
    ...counts,
    total: counts.violations + counts.unclear + counts.missing + counts.negotiable + counts.drafting + counts.policy,
  };
}

export type IssueCounts = ReturnType<typeof countIssues>;

export function issueCountLine(counts: IssueCounts) {
  if (counts.total === 0) return 'Không phát hiện vấn đề theo các tiêu chí đã kiểm tra.';
  const parts = [
    counts.violations ? `${counts.violations} vi phạm` : '',
    counts.unclear ? `${counts.unclear} chưa rõ ràng` : '',
    counts.missing ? `${counts.missing} thiếu nội dung` : '',
    counts.negotiable ? `${counts.negotiable} nên thương lượng` : '',
    counts.drafting ? `${counts.drafting} lỗi soạn thảo` : '',
    counts.policy ? `${counts.policy} trái chuẩn công ty` : '',
  ].filter(Boolean);
  return `Phát hiện ${counts.total} vấn đề: ${parts.join(', ')}.`;
}

const GROUP_ORDER: Record<string, number> = { compliance: 0, clarity: 1, completeness: 2, balance: 3, drafting: 4, policy: 5, referral: 6 };

export const groupRank = (group?: string | null) => GROUP_ORDER[group ?? ''] ?? 9;

export const compareByContractOrder = (
  a: { clauseIndex?: number | null; checkGroup?: string | null },
  b: { clauseIndex?: number | null; checkGroup?: string | null },
) =>
  (a.clauseIndex ?? Number.MAX_SAFE_INTEGER) - (b.clauseIndex ?? Number.MAX_SAFE_INTEGER) ||
  groupRank(a.checkGroup) - groupRank(b.checkGroup);

export function allPlaybookChecks(
  clausePlaybooks: ClausePlaybook[],
  contractPlaybooks: ContractPlaybook[],
): PlaybookCheck[] {
  return [...clausePlaybooks, ...contractPlaybooks].flatMap((playbook) => playbook.checks);
}

export function playbookArticleRefs(checks: PlaybookCheck[]) {
  return checks.flatMap((check) => citedRefs(check).map((ref) => ({ checkCode: check.code, ref })));
}

export const requiredContentRefs = (contractPlaybooks: ContractPlaybook[]) =>
  contractPlaybooks.flatMap((playbook) =>
    playbook.requiredContent.map((item) => ({ checkCode: `${playbook.contractType} nội dung bắt buộc`, ref: item.ref as LegalArticleRef })),
  );

export type ArticleRefStatus = 'verified' | 'source_unavailable' | 'article_not_found' | 'anchor_not_found';

export interface ArticleRefResult {
  checkCode: string;
  ref: LegalArticleRef;
  status: ArticleRefStatus;
  chunkId?: string;
}

export interface SourceAnchor {
  article: number;
  clause?: number;
  verifyText: string;
  checks: string[];
}

export const bundleArticleRefs = ({ clausePlaybooks, contractPlaybooks }: PlaybookBundle) => [
  ...playbookArticleRefs(allPlaybookChecks(clausePlaybooks, contractPlaybooks)),
  ...requiredContentRefs(contractPlaybooks),
];

export function playbookAnchorsForSource(
  sourceCode: string | null | undefined,
  checks: PlaybookCheck[],
): SourceAnchor[] {
  const anchors = new Map<string, SourceAnchor>();
  for (const { checkCode, ref } of playbookArticleRefs(checks)) {
    if (ref.sourceCode !== sourceCode) continue;
    const key = `${ref.article}:${ref.clause ?? ''}:${ref.verifyText}`;
    const anchor = anchors.get(key) ?? { article: ref.article, clause: ref.clause, verifyText: ref.verifyText, checks: [] };
    if (!anchor.checks.includes(checkCode)) anchor.checks.push(checkCode);
    anchors.set(key, anchor);
  }
  return [...anchors.values()];
}

export const checkCodesCitingSource = (sourceCode: string, checks: PlaybookCheck[]) => [
  ...new Set(playbookArticleRefs(checks).filter(({ ref }) => ref.sourceCode === sourceCode).map(({ checkCode }) => checkCode)),
];

export const fieldLabelMap = (clausePlaybooks: ClausePlaybook[], contractPlaybooks: ContractPlaybook[]) =>
  new Map(
    [...clausePlaybooks.flatMap((playbook) => playbook.fields), ...contractPlaybooks.flatMap((playbook) => playbook.fields)].map(
      (field) => [field.key, field.label],
    ),
  );

export const fieldLabelKey = (key: string) => key.split('.').pop() ?? key;


const normalizeForMatch = normalizeLegalPhrase;

interface StoredArticleChunk {
  _id: Types.ObjectId;
  legalSourceId: Types.ObjectId;
  articleNumber?: number | null;
  clauseFrom?: number | null;
  clauseTo?: number | null;
  chunkText: string;
}

const coversClause = (chunk: StoredArticleChunk, clause?: number) =>
  clause === undefined ||
  chunk.clauseFrom == null ||
  (chunk.clauseFrom <= clause && (chunk.clauseTo ?? chunk.clauseFrom) >= clause);

export async function verifyPlaybookArticleRefs(
  refs: { checkCode: string; ref: LegalArticleRef }[],
): Promise<ArticleRefResult[]> {
  if (refs.length === 0) return [];
  const sources = await LegalSourceModel.find({
    $and: [inForceSourceFilter(), { code: { $in: [...new Set(refs.map(({ ref }) => ref.sourceCode))] } }],
  }).select('code');
  const sourceIdByCode = new Map(sources.map((source) => [source.code, source._id]));

  const articleKeys = [
    ...new Map(
      refs
        .filter(({ ref }) => sourceIdByCode.has(ref.sourceCode))
        .map(({ ref }) => [
          `${ref.sourceCode}:${ref.article}`,
          { legalSourceId: sourceIdByCode.get(ref.sourceCode), articleNumber: ref.article },
        ]),
    ).values(),
  ];
  const chunks = articleKeys.length
    ? ((await LegalKnowledgeChunkModel.find({ $or: articleKeys })
        .select('_id legalSourceId articleNumber clauseFrom clauseTo chunkText')
        .lean()) as unknown as StoredArticleChunk[])
    : [];

  return refs.map(({ checkCode, ref }) => {
    const sourceId = sourceIdByCode.get(ref.sourceCode);
    if (!sourceId) return { checkCode, ref, status: 'source_unavailable' as const };
    const article = chunks.filter(
      (chunk) => String(chunk.legalSourceId) === String(sourceId) && chunk.articleNumber === ref.article,
    );
    if (article.length === 0) return { checkCode, ref, status: 'article_not_found' as const };
    const phrase = normalizeForMatch(ref.verifyText);
    const found = article.find((chunk) => coversClause(chunk, ref.clause) && normalizeForMatch(chunk.chunkText).includes(phrase));
    return found
      ? { checkCode, ref, status: 'verified' as const, chunkId: String(found._id) }
      : { checkCode, ref, status: 'anchor_not_found' as const };
  });
}
