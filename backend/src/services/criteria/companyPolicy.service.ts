import { Types } from 'mongoose';
import { AppError } from '../../errors/AppError';
import { AuditEventModel } from '../../models/auditEvent.model';
import { ContractProfileModel } from '../../models/contractProfile.model';
import { OrganizationModel } from '../../models/organization.model';
import { actorsById } from '../legal/legalSourceHistory.service';
import { getTaxonomyByCodes } from '../analysis/clauseTypeTaxonomy.service';
import { industryName, resolveIndustryCode } from '../contract/contractProfile.service';
import { BUSINESS_REVIEW_TYPES } from '../contract/personalReviewPolicy';
import { applicableChecks, policyFieldKeys } from './criteriaSet.service';
import { UNIT_SUFFIX } from './criteriaSetEvaluation.service';
import type { CriteriaSetRegistry } from './criteriaSetRegistry';
import { getActiveCriteriaSet } from './criteriaSetRelease.service';
import { CheckBasis, NUMERIC_FIELD_KINDS, CriteriaSetCheck, CriteriaSetField } from './criteriaSetSchema';
import type { PolicyRuleInput, SaveReviewPolicyInput } from '../../validations/reviewPolicy.validation';

export interface PolicyTest {
  kind: 'stated' | 'at_most' | 'at_least' | 'is_true' | 'is_false' | 'clause_present';
  field?: string;
  limit?: number;
  clauseType?: string;
}

export interface PolicyRule {
  code: string;
  contractType: string;
  party?: string;
  title: string;
  reason?: string;
  baseCheck?: string;
  test: PolicyTest;
}

export interface PolicyRuleSummary {
  code: string;
  title: string;
  contractType: string;
  contractTypeName?: string;
  party?: string;
  partyName?: string;
  reason?: string;
  baseCheck?: string;
  test: PolicyTest;
  fieldLabel?: string;
  unit?: string;
  clauseTypeName?: string;
}

export interface PolicyChanges {
  added: PolicyRuleSummary[];
  removed: PolicyRuleSummary[];
  changed: { before: PolicyRuleSummary; after: PolicyRuleSummary }[];
}

export interface ReviewPolicySnapshot {
  revision: number;
  rules: PolicyRule[];
}

interface PolicyField {
  key: string;
  label: string;
  kind: CriteriaSetField['kind'];
  unit: string;
  numeric: boolean;
  boolean: boolean;
  topic: string;
}

interface TightenableCheck {
  code: string;
  title: string;
  field: string;
  kind: 'at_most' | 'at_least';
  limits: number[];
  loosest: number;
  basisKind: CheckBasis['kind'];
  partyRoles?: string[];
}

interface ContractTypeOptions {
  contractType: { code: string; name: string };
  parties: { code: string; name: string }[];
  fields: PolicyField[];
  checks: TightenableCheck[];
}

const lowerFirst = (text: string) => text.charAt(0).toLocaleLowerCase('vi') + text.slice(1);
const formatNumber = (value: number) => value.toLocaleString('vi-VN');
const ruleCode = (n: number) => `CTY-${String(n).padStart(3, '0')}`;

function tightenable(check: CriteriaSetCheck): TightenableCheck | undefined {
  const test = check.test;
  let limits: number[];
  let kind: 'at_most' | 'at_least';
  if (test.kind === 'at_most' || test.kind === 'at_least') {
    limits = [test.limit];
    kind = test.kind;
  } else if (test.kind === 'at_most_tiered' || test.kind === 'at_least_tiered') {
    limits = [...test.tiers.map((tier) => tier.limit), ...(test.absoluteLimit === undefined ? [] : [test.absoluteLimit])];
    kind = test.kind === 'at_most_tiered' ? 'at_most' : 'at_least';
  } else return undefined;
  return {
    code: check.code,
    title: check.title,
    field: test.field,
    kind,
    limits: [...new Set(limits)].sort((a, b) => a - b),
    loosest: kind === 'at_most' ? Math.max(...limits) : Math.min(...limits),
    basisKind: check.basis.kind,
    partyRoles: check.appliesTo.partyRoles,
  };
}

function optionsFor(
  registry: CriteriaSetRegistry,
  profile: { code: string; name: string; parties: { code: string; name: string }[] },
  industry: string | null,
): ContractTypeOptions {
  const contractCriteriaSet = registry.getContractCriteriaSet(profile.code);
  const units = [
    ...registry.clauseCriteriaSets.map((criteriaSet) => ({ topic: criteriaSet.title, criteriaSet })),
    ...(contractCriteriaSet ? [{ topic: contractCriteriaSet.title, criteriaSet: contractCriteriaSet }] : []),
  ].map(({ topic, criteriaSet }) => {
    const keys = policyFieldKeys(criteriaSet, profile.code, industry);
    return {
      topic,
      fields: criteriaSet.fields.filter((field) => keys.has(field.key)),
      checks: applicableChecks(criteriaSet.checks, profile.code, industry),
    };
  });

  const fields = new Map<string, PolicyField>();
  for (const unit of units) {
    for (const field of unit.fields) {
      if (fields.has(field.key)) continue;
      fields.set(field.key, {
        key: field.key,
        label: field.label,
        kind: field.kind,
        unit: UNIT_SUFFIX[field.kind] ?? '',
        numeric: NUMERIC_FIELD_KINDS.includes(field.kind),
        boolean: field.kind === 'boolean',
        topic: unit.topic,
      });
    }
  }
  return {
    contractType: { code: profile.code, name: profile.name },
    parties: profile.parties.map((party) => ({ code: party.code, name: party.name })),
    fields: [...fields.values()],
    checks: units.flatMap((unit) => unit.checks.flatMap((check) => tightenable(check) ?? [])),
  };
}

async function loadOptions(industry: string | null, contractType?: string) {
  const codes = contractType ? [contractType] : [...BUSINESS_REVIEW_TYPES];
  if (contractType && !(BUSINESS_REVIEW_TYPES as readonly string[]).includes(contractType)) {
    throw AppError.badRequest(`Chính sách công ty không áp dụng cho loại hợp đồng: ${contractType}`);
  }
  const [registry, profiles] = await Promise.all([
    getActiveCriteriaSet(),
    ContractProfileModel.find({ code: { $in: codes } }).select('code name parties').lean(),
  ]);
  const byCode = new Map(profiles.map((profile) => [profile.code, profile]));
  return {
    registry,
    options: new Map(
      codes.flatMap((code) => {
        const profile = byCode.get(code);
        return profile ? [[code, optionsFor(registry, profile, industry)] as const] : [];
      }),
    ),
  };
}

export async function getReviewPolicyOptions(orgId: string, contractType?: string) {
  const industry = await resolveIndustryCode({ orgId });
  const { registry, options } = await loadOptions(industry, contractType);
  return {
    criteriaSetVersion: registry.version,
    industry: industry ? { code: industry, name: industryName(industry) } : null,
    testKinds: [
      { code: 'stated', label: 'Phải ghi rõ', needsField: true, fieldKind: 'text' },
      { code: 'at_most', label: 'Tối đa', needsField: true, fieldKind: 'numeric' },
      { code: 'at_least', label: 'Tối thiểu', needsField: true, fieldKind: 'numeric' },
      { code: 'is_true', label: 'Phải có', needsField: true, fieldKind: 'boolean' },
      { code: 'is_false', label: 'Không được có', needsField: true, fieldKind: 'boolean' },
      { code: 'clause_present', label: 'Phải có điều khoản', needsField: false, fieldKind: null },
    ],
    clauseTypes: getTaxonomyByCodes(
      [...new Set(registry.clauseCriteriaSets.flatMap((criteriaSet) => criteriaSet.clauseTypes))].sort(),
    ).map((entry) => ({ code: entry.code, name: entry.name })),
    contractTypes: [...options.values()],
  };
}

function clauseTypeName(code?: string) {
  return code ? getTaxonomyByCodes([code])[0]?.name : undefined;
}

function defaultTitle(test: PolicyTest, field?: PolicyField) {
  const label = field?.label ?? test.field ?? '';
  const measured = label.replace(/\s+(tối đa|tối thiểu)$/u, '');
  switch (test.kind) {
    case 'stated':
      return `Phải ghi rõ ${lowerFirst(label)}`;
    case 'at_most':
      return `${measured} tối đa ${formatNumber(test.limit ?? 0)}${field?.unit ?? ''}`;
    case 'at_least':
      return `${measured} ít nhất ${formatNumber(test.limit ?? 0)}${field?.unit ?? ''}`;
    case 'is_true':
      return `Phải có: ${label}`;
    case 'is_false':
      return `Không được có: ${label}`;
    case 'clause_present':
      return `Phải có điều khoản ${lowerFirst(clauseTypeName(test.clauseType) ?? test.clauseType ?? '')}`;
  }
}

function ruleProblemOf(rule: PolicyRule | PolicyRuleInput, options?: ContractTypeOptions): string | undefined {
  if (!options) return `loại hợp đồng ${rule.contractType} không áp dụng chính sách công ty`;
  if (rule.party && !options.parties.some((party) => party.code === rule.party)) {
    return `bên "${rule.party}" không thuộc ${options.contractType.name}`;
  }
  const test = rule.test;
  if (test.kind === 'clause_present') return undefined;
  const field = options.fields.find((item) => item.key === test.field);
  if (!field) return `thông tin "${test.field}" không được hệ thống đọc cho ${options.contractType.name}`;
  if ((test.kind === 'at_most' || test.kind === 'at_least') && !field.numeric) {
    return `"${field.label}" không phải giá trị số nên không so ngưỡng được`;
  }
  if ((test.kind === 'is_true' || test.kind === 'is_false') && !field.boolean) {
    return `"${field.label}" không phải thông tin có/không`;
  }
  if (test.kind === 'stated' && field.boolean) {
    return `"${field.label}" là thông tin có/không, hãy dùng "Phải có" hoặc "Không được có"`;
  }
  return undefined;
}

function baseProblemOf(rule: PolicyRule | PolicyRuleInput, options: ContractTypeOptions): string | undefined {
  const test = rule.test;
  if (!rule.baseCheck || test.kind === 'clause_present') return undefined;
  const field = options.fields.find((item) => item.key === test.field);
  if (!field) return undefined;
  const base = options.checks.find((check) => check.code === rule.baseCheck);
  if (!base) return `tiêu chí ${rule.baseCheck} không có ngưỡng để siết cho ${options.contractType.name}`;
  if (base.field !== test.field || base.kind !== test.kind) {
    return `ngưỡng phải cùng thông tin và cùng chiều với tiêu chí ${base.code}`;
  }
  const limit = test.limit ?? 0;
  if (base.kind === 'at_most' ? limit >= base.loosest : limit <= base.loosest) {
    return `ngưỡng phải chặt hơn ${base.kind === 'at_most' ? 'mức tối đa' : 'mức tối thiểu'} ${formatNumber(base.loosest)}${field.unit} của tiêu chí ${base.code}`;
  }
  if (rule.party && base.partyRoles && !base.partyRoles.includes(rule.party)) {
    return `tiêu chí ${base.code} không dành cho bên đã chọn`;
  }
  return undefined;
}

function problemOf(rule: PolicyRule | PolicyRuleInput, options?: ContractTypeOptions): string | undefined {
  return ruleProblemOf(rule, options) ?? (options ? baseProblemOf(rule, options) : undefined);
}

function staleText(rule: PolicyRule, options?: ContractTypeOptions) {
  const problem = ruleProblemOf(rule, options);
  if (problem) return `Tiêu chí này không còn chấm được: ${problem}. Khi rà soát, tiêu chí ghi "Không kiểm tra được" hoặc "Không áp dụng". Hãy sửa hoặc xoá tiêu chí.`;
  const baseProblem = options ? baseProblemOf(rule, options) : undefined;
  if (baseProblem) return `Chuẩn chung đã thay đổi: ${baseProblem}. Tiêu chí vẫn được chấm như hiện tại, nhưng cần sửa ngưỡng thì mới lưu được thay đổi khác của chính sách.`;
  return undefined;
}

function ruleView(rule: PolicyRule, options?: ContractTypeOptions) {
  const field = options?.fields.find((item) => item.key === rule.test.field);
  const base = options?.checks.find((check) => check.code === rule.baseCheck);
  return {
    ...rule,
    contractTypeName: options?.contractType.name,
    partyName: options?.parties.find((party) => party.code === rule.party)?.name,
    field: field ? { key: field.key, label: field.label, unit: field.unit, topic: field.topic } : undefined,
    clauseTypeName: clauseTypeName(rule.test.clauseType),
    base: base ? { code: base.code, title: base.title, kind: base.kind, limits: base.limits, basisKind: base.basisKind } : undefined,
    stale: staleText(rule, options),
  };
}

function ruleSignature(rule: PolicyRuleInput | PolicyRule) {
  const test = rule.test;
  return [rule.contractType, rule.party ?? '*', test.kind, 'field' in test ? test.field : '', 'clauseType' in test ? test.clauseType : ''].join('|');
}

function plainTest(test: PolicyTest): PolicyTest {
  return {
    kind: test.kind,
    ...(test.field ? { field: test.field } : {}),
    ...(typeof test.limit === 'number' ? { limit: test.limit } : {}),
    ...(test.clauseType ? { clauseType: test.clauseType } : {}),
  };
}

function ruleSummary(rule: PolicyRule, options?: ContractTypeOptions): PolicyRuleSummary {
  const field = options?.fields.find((item) => item.key === rule.test.field);
  const partyName = rule.party ? options?.parties.find((party) => party.code === rule.party)?.name : undefined;
  const clauseName = clauseTypeName(rule.test.clauseType);
  return {
    code: rule.code,
    title: rule.title,
    contractType: rule.contractType,
    ...(options ? { contractTypeName: options.contractType.name } : {}),
    ...(rule.party ? { party: rule.party } : {}),
    ...(partyName ? { partyName } : {}),
    ...(rule.reason ? { reason: rule.reason } : {}),
    ...(rule.baseCheck ? { baseCheck: rule.baseCheck } : {}),
    test: plainTest(rule.test),
    ...(field ? { fieldLabel: field.label, unit: field.unit } : {}),
    ...(clauseName ? { clauseTypeName: clauseName } : {}),
  };
}

function ruleContent(rule: PolicyRule) {
  return JSON.stringify([
    rule.contractType,
    rule.party ?? null,
    rule.title,
    rule.reason ?? null,
    rule.baseCheck ?? null,
    plainTest(rule.test),
  ]);
}

function policyChanges(
  before: PolicyRule[],
  after: PolicyRule[],
  options: Map<string, ContractTypeOptions>,
): PolicyChanges {
  const summary = (rule: PolicyRule) => ruleSummary(rule, options.get(rule.contractType));
  const previous = new Map(before.map((rule) => [rule.code, rule]));
  const kept = new Set(after.map((rule) => rule.code));
  return {
    added: after.filter((rule) => !previous.has(rule.code)).map(summary),
    removed: before.filter((rule) => !kept.has(rule.code)).map(summary),
    changed: after.flatMap((rule) => {
      const old = previous.get(rule.code);
      return old && ruleContent(old) !== ruleContent(rule) ? [{ before: summary(old), after: summary(rule) }] : [];
    }),
  };
}

const hasChanges = (changes: PolicyChanges) => changes.added.length + changes.removed.length + changes.changed.length > 0;

async function loadPolicy(orgId: string) {
  const organization = await OrganizationModel.findById(orgId).select('+reviewPolicy').lean();
  if (!organization) throw AppError.notFound('Không tìm thấy tổ chức.');
  return organization.reviewPolicy ?? undefined;
}

export async function getReviewPolicy(orgId: string) {
  const policy = await loadPolicy(orgId);
  const rules = (policy?.rules ?? []) as PolicyRule[];
  const { options } = await loadOptions(await resolveIndustryCode({ orgId }));
  return {
    revision: policy?.revision ?? 0,
    updatedAt: policy?.updatedAt ?? null,
    updatedBy: policy?.updatedBy?.toString() ?? null,
    rules: rules.map((rule) => ruleView(rule, options.get(rule.contractType))),
  };
}

export async function saveReviewPolicy(orgId: string, userId: string, input: SaveReviewPolicyInput) {
  const current = await loadPolicy(orgId);
  const currentRevision = current?.revision ?? 0;
  if (input.revision !== currentRevision) {
    throw AppError.conflict('Chính sách công ty vừa được người khác cập nhật. Vui lòng tải lại.', 'REVIEW_POLICY_CHANGED');
  }
  const { options } = await loadOptions(await resolveIndustryCode({ orgId }));
  const existing = new Set(((current?.rules ?? []) as PolicyRule[]).map((rule) => rule.code));
  let nextCode = current?.nextCode ?? 1;
  const codes = new Set<string>();
  const signatures = new Set<string>();

  const rules: PolicyRule[] = input.rules.map((rule, i) => {
    const at = `Tiêu chí thứ ${i + 1}`;
    const typeOptions = options.get(rule.contractType);
    const problem = problemOf(rule, typeOptions);
    if (problem) throw AppError.badRequest(`${at}: ${problem}.`, 'INVALID_POLICY_RULE');
    if (rule.code && !existing.has(rule.code)) {
      throw AppError.badRequest(`${at}: mã ${rule.code} không có trong chính sách hiện tại.`, 'INVALID_POLICY_RULE');
    }
    const code = rule.code ?? ruleCode(nextCode++);
    if (codes.has(code)) throw AppError.badRequest(`${at}: mã ${code} bị lặp.`, 'INVALID_POLICY_RULE');
    codes.add(code);
    const signature = ruleSignature(rule);
    if (signatures.has(signature)) {
      throw AppError.badRequest(`${at}: trùng với một tiêu chí khác cùng loại hợp đồng, cùng bên và cùng thông tin.`, 'INVALID_POLICY_RULE');
    }
    signatures.add(signature);
    const field = typeOptions?.fields.find((item) => 'field' in rule.test && item.key === rule.test.field);
    return {
      code,
      contractType: rule.contractType,
      ...(rule.party ? { party: rule.party } : {}),
      title: rule.title ?? defaultTitle(rule.test, field),
      ...(rule.reason ? { reason: rule.reason } : {}),
      ...(rule.baseCheck ? { baseCheck: rule.baseCheck } : {}),
      test: rule.test,
    };
  });

  const changes = policyChanges((current?.rules ?? []) as PolicyRule[], rules, options);
  if (!hasChanges(changes)) return { policy: await getReviewPolicy(orgId), changes: null };

  const saved = await OrganizationModel.updateOne(
    {
      _id: orgId,
      ...(current ? { 'reviewPolicy.revision': currentRevision } : { reviewPolicy: { $exists: false } }),
    },
    {
      $set: {
        reviewPolicy: { rules, revision: currentRevision + 1, nextCode, updatedAt: new Date(), updatedBy: userId },
      },
    },
  );
  if (!saved.modifiedCount) {
    throw AppError.conflict('Chính sách công ty vừa được người khác cập nhật. Vui lòng tải lại.', 'REVIEW_POLICY_CHANGED');
  }
  return { policy: await getReviewPolicy(orgId), changes };
}

export const REVIEW_POLICY_AUDIT_ACTION = 'organization.review_policy_update' as const;

const summaries = (value: unknown) => (Array.isArray(value) ? (value as PolicyRuleSummary[]) : []);

export async function listReviewPolicyHistory(orgId: string, page: number, limit: number) {
  const filter = { action: REVIEW_POLICY_AUDIT_ACTION, orgId: new Types.ObjectId(orgId) };
  const [events, total] = await Promise.all([
    AuditEventModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    AuditEventModel.countDocuments(filter),
  ]);
  const actors = await actorsById(events.map((event) => event.actorId));
  const items = events.map((event) => {
    const changes = (event.changes ?? {}) as Record<string, unknown>;
    const detailed = Array.isArray(changes.added) || Array.isArray(changes.removed) || Array.isArray(changes.changed);
    return {
      _id: String(event._id),
      revision: typeof changes.revision === 'number' ? changes.revision : null,
      ruleCount: typeof changes.rules === 'number' ? changes.rules : null,
      actor: actors.get(String(event.actorId)) ?? { id: event.actorId ? String(event.actorId) : null, name: null, email: null },
      actorRole: event.actorRole,
      detailed,
      added: summaries(changes.added),
      removed: summaries(changes.removed),
      changed: (Array.isArray(changes.changed) ? changes.changed : []) as PolicyChanges['changed'],
      createdAt: event.createdAt,
    };
  });
  return { items, total };
}

export async function policySnapshotFor(
  orgId: string,
  contract: { type?: string | null; ownerType?: string | null },
): Promise<ReviewPolicySnapshot | undefined> {
  if (contract.ownerType !== 'organization' || !contract.type) return undefined;
  return loadPolicySnapshot(orgId, contract.type);
}

export async function loadPolicySnapshot(orgId: string, contractType: string): Promise<ReviewPolicySnapshot | undefined> {
  const policy = await OrganizationModel.findById(orgId).select('+reviewPolicy').lean();
  const rules = ((policy?.reviewPolicy?.rules ?? []) as PolicyRule[]).filter((rule) => rule.contractType === contractType);
  if (!policy?.reviewPolicy || !rules.length) return undefined;
  return { revision: policy.reviewPolicy.revision, rules };
}
