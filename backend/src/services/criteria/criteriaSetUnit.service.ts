import { HydratedDocument } from 'mongoose';
import { AppError } from '../../errors/AppError';
import { listClauseTaxonomy } from '../analysis/clauseTypeTaxonomy.service';
import { ContractProfileModel } from '../../models/contractProfile.model';
import { CriteriaSetUnit, CriteriaSetUnitKind, CriteriaSetUnitModel } from '../../models/criteriaSetUnit.model';
import type { CreateCriteriaSetUnitInput } from '../../validations/criteriaSet.validation';
import { LEGAL_SOURCE_CATALOG } from '../legal/legalSourceCatalog.data';
import { activeReleaseUnitIds, FACTS_UNIT_TITLE, hasPendingChanges } from './criteriaSetRelease.service';
import {
  ASPECT_NAMES,
  ASPECTS,
  BASIS_LABELS,
  CHECK_GROUPS,
  ClauseCriteriaSet,
  EVIDENCE_STANDARD_LABELS,
  EVIDENCE_STANDARDS,
  clauseCriteriaSetSchema,
  ContractCriteriaSet,
  contractCriteriaSetSchema,
  FactDefinition,
  factListSchema,
  FAILED_CHECK_LABELS,
  FIELD_KINDS,
  NUMERIC_FIELD_KINDS,
  CriteriaSetCheck,
  REVIEW_STATUSES,
} from './criteriaSetSchema';

type UnitDefinition = FactDefinition[] | ClauseCriteriaSet | ContractCriteriaSet;
type UnitDoc = HydratedDocument<CriteriaSetUnit>;

const KIND_ORDER: Record<CriteriaSetUnitKind, number> = { facts: 0, contract: 1, clause: 2 };

const definitionSchemaOf = (kind: CriteriaSetUnitKind) =>
  kind === 'facts' ? factListSchema : kind === 'clause' ? clauseCriteriaSetSchema : contractCriteriaSetSchema;

function parseDefinition(kind: CriteriaSetUnitKind, value: unknown): UnitDefinition {
  const parsed = definitionSchemaOf(kind).safeParse(value);
  if (parsed.success) return parsed.data;
  const issues = parsed.error.issues.slice(0, 50).map((issue) => ({ path: issue.path.join('.'), message: issue.message }));
  throw new AppError('Nội dung bản nháp không hợp lệ.', 400, true, 'CRITERIA_SET_DEFINITION_INVALID', { issues });
}

const storedDefinition = (unit: Pick<CriteriaSetUnit, 'kind'>, json: string | null | undefined) =>
  json ? (JSON.parse(json) as UnitDefinition) : null;

const checksOf = (definition: UnitDefinition | null): CriteriaSetCheck[] =>
  !definition || Array.isArray(definition) ? [] : definition.checks;

const titleOf = (definition: UnitDefinition) => (Array.isArray(definition) ? FACTS_UNIT_TITLE : definition.title);

function summary(unit: UnitDoc, draft: UnitDefinition) {
  const checks = checksOf(draft);
  return {
    id: unit.id as string,
    kind: unit.kind,
    key: unit.key,
    title: unit.title,
    status: unit.status,
    revision: unit.revision,
    hasUnpublishedChanges: unit.hasUnpublishedChanges,
    published: unit.publishedJson !== null,
    checks: checks.length,
    approvedChecks: checks.filter((check) => check.review.status === 'approved').length,
    ...(Array.isArray(draft) ? { facts: draft.length } : {}),
    updatedBy: unit.updatedBy ?? null,
    updatedAt: unit.get('updatedAt') as Date,
  };
}

function view(unit: UnitDoc) {
  const draft = storedDefinition(unit, unit.draftJson) as UnitDefinition;
  return { ...summary(unit, draft), draft, published: storedDefinition(unit, unit.publishedJson) };
}

async function findUnit(id: string) {
  const unit = await CriteriaSetUnitModel.findById(id);
  if (!unit) throw AppError.notFound('Không tìm thấy nhóm tiêu chí.');
  return unit;
}

export async function listCriteriaSetUnits(kind?: CriteriaSetUnitKind) {
  const units = await CriteriaSetUnitModel.find(kind ? { kind } : {}).select('-publishedJson');
  return units
    .map((unit) => summary(unit, JSON.parse(unit.draftJson) as UnitDefinition))
    .sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.title.localeCompare(b.title, 'vi'));
}

export async function getCriteriaSetUnit(id: string) {
  return view(await findUnit(id));
}

async function otherUnits(excludeId?: string) {
  return CriteriaSetUnitModel.find(excludeId ? { _id: { $ne: excludeId } } : {}).select('kind key title status draftJson publishedJson');
}

function assertCodesFree(definition: UnitDefinition, others: UnitDoc[]) {
  const codes = checksOf(definition).map((check) => check.code);
  const repeated = [...new Set(codes.filter((code, i) => codes.indexOf(code) !== i))];
  if (repeated.length > 0) {
    throw new AppError(`Mã tiêu chí bị lặp: ${repeated.join(', ')}.`, 400, true, 'CRITERIA_SET_CHECK_CODE_REPEATED', { codes: repeated });
  }
  const owners = new Map<string, string>();
  for (const unit of others) {
    if (unit.kind === 'facts') continue;
    for (const json of [unit.draftJson, unit.publishedJson]) {
      for (const check of checksOf(JSON.parse(json ?? 'null') as UnitDefinition | null)) owners.set(check.code, unit.title);
    }
  }
  const taken = codes.filter((code) => owners.has(code));
  if (taken.length > 0) {
    throw AppError.conflict(
      `Mã tiêu chí đã được dùng ở nhóm khác: ${taken.map((code) => `${code} (${owners.get(code)})`).join(', ')}.`,
      'CRITERIA_SET_CHECK_CODE_TAKEN',
      { codes: taken },
    );
  }
}

function assertClauseTypesFree(definition: ClauseCriteriaSet, others: UnitDoc[]) {
  if (definition.clauseTypes.length === 0) {
    throw AppError.badRequest('Nhóm tiêu chí theo điều khoản phải có ít nhất một loại điều khoản.', 'CRITERIA_SET_CLAUSE_TYPES_EMPTY');
  }
  const taken = others.flatMap((unit) => {
    if (unit.kind !== 'clause' || unit.status !== 'active') return [];
    const types = (JSON.parse(unit.draftJson) as ClauseCriteriaSet).clauseTypes;
    return definition.clauseTypes.filter((type) => types.includes(type)).map((type) => ({ type, title: unit.title }));
  });
  if (taken.length > 0) {
    throw AppError.conflict(
      `Loại điều khoản đã thuộc nhóm tiêu chí khác: ${taken.map((item) => `${item.type} (${item.title})`).join(', ')}.`,
      'CRITERIA_SET_CLAUSE_TYPE_TAKEN',
      { clauseTypes: taken.map((item) => item.type) },
    );
  }
}

function assertPublishedChecksKept(unit: UnitDoc, definition: UnitDefinition) {
  const kept = new Set(checksOf(definition).map((check) => check.code));
  const removed = checksOf(storedDefinition(unit, unit.publishedJson)).filter((check) => !kept.has(check.code)).map((check) => check.code);
  if (removed.length > 0) {
    throw new AppError(
      `Không thể xoá hoặc đổi mã tiêu chí đã áp dụng: ${removed.join(', ')}. Hãy đặt trạng thái "rejected" để tắt tiêu chí.`,
      400,
      true,
      'CRITERIA_SET_CHECK_REMOVED',
      { codes: removed },
    );
  }
}

function diffBy<T>(before: T[], after: T[], keyOf: (item: T) => string) {
  const beforeByKey = new Map(before.map((item) => [keyOf(item), JSON.stringify(item)]));
  const afterByKey = new Map(after.map((item) => [keyOf(item), JSON.stringify(item)]));
  return {
    added: [...afterByKey.keys()].filter((key) => !beforeByKey.has(key)),
    removed: [...beforeByKey.keys()].filter((key) => !afterByKey.has(key)),
    changed: [...afterByKey.keys()].filter((key) => beforeByKey.has(key) && beforeByKey.get(key) !== afterByKey.get(key)),
  };
}

function nonEmpty(diff: ReturnType<typeof diffBy>) {
  return Object.fromEntries(Object.entries(diff).filter(([, keys]) => keys.length > 0));
}

function describeChanges(before: UnitDefinition | null, after: UnitDefinition): Record<string, unknown> {
  if (Array.isArray(after)) {
    const facts = nonEmpty(diffBy(Array.isArray(before) ? before : [], after, (fact) => fact.code));
    return Object.keys(facts).length ? { facts } : {};
  }
  const previous = before && !Array.isArray(before) ? before : null;
  const checks = nonEmpty(diffBy(previous?.checks ?? [], after.checks, (check) => check.code));
  const fields = nonEmpty(diffBy(previous?.fields ?? [], after.fields, (field) => field.key));
  const otherContent = (definition: ClauseCriteriaSet | ContractCriteriaSet | null) =>
    definition ? JSON.stringify({ ...definition, checks: undefined, fields: undefined }) : null;
  return {
    ...(Object.keys(checks).length ? { checks } : {}),
    ...(Object.keys(fields).length ? { fields } : {}),
    ...(otherContent(after) !== otherContent(previous) ? { otherContent: true } : {}),
  };
}

export async function createCriteriaSetUnit(userId: string, input: CreateCriteriaSetUnitInput) {
  const definition = parseDefinition(input.kind, input.definition) as ClauseCriteriaSet | ContractCriteriaSet;
  const others = await otherUnits();
  let key: string;
  if ('clauseTypes' in definition) {
    assertClauseTypesFree(definition, others);
    key = definition.clauseTypes[0];
  } else {
    key = definition.contractType;
    if (!(await ContractProfileModel.exists({ code: key }))) {
      throw AppError.badRequest(`Loại hợp đồng "${key}" không tồn tại.`, 'CRITERIA_SET_CONTRACT_TYPE_UNKNOWN');
    }
  }
  if (others.some((unit) => unit.kind === input.kind && unit.key === key)) {
    throw AppError.conflict('Đã có nhóm tiêu chí cho mục này.', 'CRITERIA_SET_UNIT_EXISTS');
  }
  assertCodesFree(definition, others);
  const unit = await CriteriaSetUnitModel.create({
    kind: input.kind,
    key,
    title: titleOf(definition),
    draftJson: JSON.stringify(definition),
    publishedJson: null,
    hasUnpublishedChanges: true,
    createdBy: userId,
    updatedBy: userId,
  });
  return { unit: view(unit), changes: describeChanges(null, definition) };
}

export async function saveCriteriaSetUnit(userId: string, id: string, revision: number, value: unknown) {
  const unit = await findUnit(id);
  const definition = parseDefinition(unit.kind, value);
  if (!Array.isArray(definition)) {
    const others = await otherUnits(id);
    if ('contractType' in definition && definition.contractType !== unit.key) {
      throw AppError.badRequest('Không thể đổi loại hợp đồng của nhóm tiêu chí.', 'CRITERIA_SET_CONTRACT_TYPE_LOCKED');
    }
    if ('clauseTypes' in definition) {
      if (!definition.clauseTypes.includes(unit.key as ClauseCriteriaSet['clauseTypes'][number])) {
        throw AppError.badRequest(
          `Nhóm tiêu chí phải giữ loại điều khoản "${unit.key}" đã dùng để tạo nhóm.`,
          'CRITERIA_SET_CLAUSE_KEY_LOCKED',
        );
      }
      if (unit.status === 'active') assertClauseTypesFree(definition, others);
    }
    assertCodesFree(definition, others);
  }
  assertPublishedChecksKept(unit, definition);

  const draftJson = JSON.stringify(definition);
  const before = storedDefinition(unit, unit.draftJson);
  const inActiveRelease = (await activeReleaseUnitIds()).has(id);
  const pending = hasPendingChanges({ status: unit.status, draftJson, publishedJson: unit.publishedJson }, inActiveRelease);
  const updated = await CriteriaSetUnitModel.findOneAndUpdate(
    { _id: id, revision },
    {
      $set: { draftJson, title: titleOf(definition), hasUnpublishedChanges: pending, updatedBy: userId },
      $inc: { revision: 1 },
    },
    { new: true },
  );
  if (!updated) {
    throw AppError.conflict('Nhóm tiêu chí vừa được người khác sửa. Vui lòng tải lại trước khi lưu.', 'CRITERIA_SET_UNIT_CHANGED');
  }
  return { unit: view(updated), changes: describeChanges(before, definition) };
}

export async function deleteCriteriaSetUnit(id: string, revision: number) {
  const unit = await findUnit(id);
  if (unit.kind === 'facts') throw AppError.badRequest('Không thể xoá danh sách điều kiện áp dụng.', 'CRITERIA_SET_FACTS_LOCKED');
  if (unit.publishedJson !== null) {
    throw AppError.conflict('Nhóm tiêu chí đã được áp dụng nên không thể xoá.', 'CRITERIA_SET_UNIT_PUBLISHED');
  }
  const deleted = await CriteriaSetUnitModel.deleteOne({ _id: id, revision, publishedJson: null });
  if (deleted.deletedCount === 0) {
    throw AppError.conflict('Nhóm tiêu chí vừa được người khác sửa. Vui lòng tải lại.', 'CRITERIA_SET_UNIT_CHANGED');
  }
  return { id, kind: unit.kind, key: unit.key, title: unit.title };
}

async function setUnitStatus(userId: string, id: string, revision: number, status: 'active' | 'retired') {
  const unit = await findUnit(id);
  if (unit.kind === 'facts') throw AppError.badRequest('Không thể tạm ngừng danh sách điều kiện áp dụng.', 'CRITERIA_SET_FACTS_LOCKED');
  if (unit.status === status) {
    throw AppError.conflict(
      status === 'retired' ? 'Nhóm tiêu chí đã được tạm ngừng.' : 'Nhóm tiêu chí đang được dùng.',
      status === 'retired' ? 'CRITERIA_SET_UNIT_RETIRED' : 'CRITERIA_SET_UNIT_ACTIVE',
    );
  }
  if (status === 'active') {
    const draft = storedDefinition(unit, unit.draftJson) as UnitDefinition;
    const others = await otherUnits(id);
    if (!Array.isArray(draft) && 'clauseTypes' in draft) assertClauseTypesFree(draft, others);
    assertCodesFree(draft, others);
  }
  const inActiveRelease = (await activeReleaseUnitIds()).has(id);
  const updated = await CriteriaSetUnitModel.findOneAndUpdate(
    { _id: id, revision },
    {
      $set: { status, hasUnpublishedChanges: hasPendingChanges({ ...unit.toObject(), status }, inActiveRelease), updatedBy: userId },
      $inc: { revision: 1 },
    },
    { new: true },
  );
  if (!updated) {
    throw AppError.conflict('Nhóm tiêu chí vừa được người khác sửa. Vui lòng tải lại.', 'CRITERIA_SET_UNIT_CHANGED');
  }
  return view(updated);
}

export const retireCriteriaSetUnit = (userId: string, id: string, revision: number) => setUnitStatus(userId, id, revision, 'retired');
export const restoreCriteriaSetUnit = (userId: string, id: string, revision: number) => setUnitStatus(userId, id, revision, 'active');

const TEST_KINDS = [
  { kind: 'stated', label: 'Hợp đồng có nêu nội dung', params: ['field'], fieldNeed: 'any' },
  { kind: 'all_stated', label: 'Hợp đồng nêu đủ các nội dung', params: ['fields'], fieldNeed: 'any' },
  { kind: 'at_most', label: 'Giá trị không vượt quá mức', params: ['field', 'limit'], fieldNeed: 'numeric' },
  { kind: 'at_least', label: 'Giá trị không thấp hơn mức', params: ['field', 'limit'], fieldNeed: 'numeric' },
  { kind: 'at_most_tiered', label: 'Giá trị không vượt quá mức theo từng trường hợp', params: ['field', 'tiers', 'absoluteLimit'], fieldNeed: 'numeric' },
  { kind: 'at_least_tiered', label: 'Giá trị không thấp hơn mức theo từng trường hợp', params: ['field', 'tiers', 'absoluteLimit'], fieldNeed: 'numeric' },
  { kind: 'fails_when_all', label: 'Không đạt khi mọi điều kiện cùng xảy ra', params: ['conditions'], fieldNeed: 'condition' },
  { kind: 'clause_present', label: 'Hợp đồng có điều khoản', params: ['clauseType'], fieldNeed: 'none', contractCriteriaSetOnly: true },
];

const CONDITION_OPS = [
  { op: 'greater_than', label: 'Lớn hơn', fieldNeed: 'numeric', needsValue: true },
  { op: 'less_than', label: 'Nhỏ hơn', fieldNeed: 'numeric', needsValue: true },
  { op: 'is_true', label: 'Có (đúng)', fieldNeed: 'boolean', needsValue: false },
  { op: 'not_stated', label: 'Không nêu', fieldNeed: 'any', needsValue: false },
];

const FIELD_KIND_LABELS: Record<(typeof FIELD_KINDS)[number], string> = {
  party: 'Một bên của hợp đồng',
  text: 'Văn bản',
  money: 'Số tiền',
  number: 'Số',
  percent: 'Phần trăm',
  interest_rate: 'Lãi suất',
  months: 'Số tháng',
  days: 'Số ngày',
  hours: 'Số giờ',
  date_or_event: 'Ngày hoặc sự kiện',
  boolean: 'Có/không',
};

const REVIEW_STATUS_LABELS: Record<(typeof REVIEW_STATUSES)[number], string> = {
  draft: 'Nháp, chưa áp dụng',
  approved: 'Đã duyệt, được áp dụng',
  rejected: 'Đã tắt',
};

export async function getCriteriaSetMeta() {
  const taxonomy = listClauseTaxonomy();
  const [profiles, factsUnit] = await Promise.all([
    ContractProfileModel.find().select('code name parties clauseCategories').sort({ code: 1 }).lean(),
    CriteriaSetUnitModel.findOne({ kind: 'facts' }).select('draftJson').lean(),
  ]);
  const facts = factsUnit ? (JSON.parse(factsUnit.draftJson) as FactDefinition[]) : [];
  return {
    checkGroups: CHECK_GROUPS.map((code) => ({ code, failedLabel: FAILED_CHECK_LABELS[code] })),
    basisKinds: Object.entries(BASIS_LABELS).map(([code, label]) => ({ code, label })),
    testKinds: TEST_KINDS,
    conditionOps: CONDITION_OPS,
    fieldKinds: FIELD_KINDS.map((code) => ({ code, label: FIELD_KIND_LABELS[code], numeric: NUMERIC_FIELD_KINDS.includes(code) })),
    aspects: ASPECTS.map((code) => ({ code, label: ASPECT_NAMES[code] })),
    evidenceStandards: EVIDENCE_STANDARDS.map((code) => ({ code, ...EVIDENCE_STANDARD_LABELS[code] })),
    reviewStatuses: REVIEW_STATUSES.map((code) => ({ code, label: REVIEW_STATUS_LABELS[code] })),
    clauseTypes: taxonomy.map((entry) => ({ code: entry.code, name: entry.name })),
    contractTypes: profiles.map((profile) => ({
      code: profile.code,
      name: profile.name,
      parties: profile.parties.map((party) => ({ code: party.code, name: party.name })),
      clauseTypes: profile.clauseCategories,
    })),
    legalSources: Object.entries(LEGAL_SOURCE_CATALOG).map(([code, label]) => ({ code, label })),
    facts: facts.map((fact) => ({ code: fact.code, label: fact.label })),
  };
}
