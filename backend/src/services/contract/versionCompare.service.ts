import { Types } from 'mongoose';
import { AppError } from '../../errors/AppError';
import { ClauseModel } from '../../models/clause.model';
import { ContractModel } from '../../models/contract.model';
import { ContractVersionModel } from '../../models/contractVersion.model';
import { CriteriaSetReleaseModel } from '../../models/criteriaSetRelease.model';
import { ReviewModel } from '../../models/review.model';
import { decryptField } from '../../utils/fieldEncryption';
import type { CriterionResult } from '../criteria/reviewCriteria';

export const COMPARE_STATUSES = [
  'resolved',
  'remaining',
  'new',
  'no_longer_checkable',
  'not_comparable',
  'unchanged',
] as const;
export type CompareStatus = (typeof COMPARE_STATUSES)[number];

const STATUS_LABELS: Record<CompareStatus, string> = {
  resolved: 'Đã khắc phục',
  remaining: 'Còn tồn tại',
  new: 'Phát sinh mới',
  no_longer_checkable: 'Không còn kiểm tra được',
  not_comparable: 'Không so sánh được',
  unchanged: 'Không thay đổi',
};

const IMPROVED_LABEL = 'Đã cải thiện nhưng chưa đạt';
const ONLY_IN_LABELS = {
  from: 'Chỉ được đánh giá ở phiên bản trước vì phiên bản sau không còn nội dung liên quan',
  to: 'Chỉ được đánh giá ở phiên bản sau vì phiên bản trước chưa có nội dung liên quan',
} as const;
const UNSTABLE_LABEL = 'Kết quả thay đổi dù điều khoản không đổi';

interface ComparedReview {
  versionId: Types.ObjectId;
  versionNumber: number;
  reviewId: Types.ObjectId;
  finishedAt: Date | null;
  criteriaSetVersion: string | null;
  policyRevision: number | null;
  industry: string | null;
  criteria: CriterionResult[];
  clauseText: Map<number, string>;
  clauseTitle: Map<number, string | undefined>;
  normalizedClauses: Set<string>;
}

const keyOf = (item: CriterionResult) => `${item.source}:${item.code}`;

const isIssue = (item: CriterionResult) => item.outcome === 'failed';
const isUncertain = (item: CriterionResult) => item.outcome === 'not_checked' || item.outcome === 'unverified';

function normalizeClause(text: string) {
  return text
    .normalize('NFC')
    .replace(/^\s*(điều|khoản|mục)\s+[\divxlc]+[.:)]?\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

async function loadVersionReview(contractId: string, orgId: string, versionId: Types.ObjectId, versionNumber: number) {
  const review = await ReviewModel.findOne({ contractId, orgId, versionId, status: 'completed' })
    .sort({ finishedAt: -1 })
    .select('+criteria +policySnapshot finishedAt criteriaSetReleaseId industry')
    .lean();
  if (!review) {
    throw AppError.conflict(
      `Phiên bản ${versionNumber} chưa có lượt rà soát hoàn thành.`,
      'VERSION_NOT_REVIEWED',
      { versionId: String(versionId), versionNumber },
    );
  }
  const criteria = (review.criteria ?? []) as CriterionResult[];
  if (criteria.length === 0) {
    throw AppError.conflict(
      `Lượt rà soát của phiên bản ${versionNumber} được thực hiện trước khi hệ thống lưu bảng tiêu chí. Vui lòng rà soát lại phiên bản này để so sánh.`,
      'CRITERIA_UNAVAILABLE',
      { versionId: String(versionId), versionNumber, reviewId: String(review._id) },
    );
  }
  const [clauses, release] = await Promise.all([
    ClauseModel.find({ reviewId: review._id }).select('index title text').lean(),
    review.criteriaSetReleaseId
      ? CriteriaSetReleaseModel.findById(review.criteriaSetReleaseId).select('version').lean()
      : null,
  ]);
  const clauseText = new Map<number, string>();
  const clauseTitle = new Map<number, string | undefined>();
  const normalizedClauses = new Set<string>();
  for (const clause of clauses) {
    const text = normalizeClause(String(decryptField(clause.text)));
    clauseText.set(clause.index, text);
    clauseTitle.set(clause.index, clause.title ?? undefined);
    if (text) normalizedClauses.add(text);
  }
  return {
    versionId,
    versionNumber,
    reviewId: review._id as Types.ObjectId,
    finishedAt: review.finishedAt ?? null,
    criteriaSetVersion: release?.version ?? null,
    policyRevision: review.policySnapshot?.revision ?? null,
    industry: review.industry ?? null,
    criteria,
    clauseText,
    clauseTitle,
    normalizedClauses,
  } satisfies ComparedReview;
}

function statusOf(
  before: CriterionResult | undefined,
  after: CriterionResult | undefined,
  sameBasis: boolean,
): CompareStatus {
  if (!before || !after) {
    if (!sameBasis) return 'not_comparable';
    if (before) return isIssue(before) ? 'resolved' : 'unchanged';
    return after && isIssue(after) ? 'new' : 'unchanged';
  }
  if (isIssue(before)) {
    if (isIssue(after)) return 'remaining';
    if (isUncertain(after)) return 'no_longer_checkable';
    return 'resolved';
  }
  return isIssue(after) ? 'new' : 'unchanged';
}

function improved(before: CriterionResult, after: CriterionResult) {
  if (typeof before.observed !== 'number' || typeof after.observed !== 'number') return false;
  if (after.limitKind === 'at_most') return after.observed < before.observed;
  if (after.limitKind === 'at_least') return after.observed > before.observed;
  return false;
}

function clauseUnchanged(
  before: CriterionResult,
  after: CriterionResult,
  from: ComparedReview,
  to: ComparedReview,
) {
  const beforeText = before.clauseIndex == null ? undefined : from.clauseText.get(before.clauseIndex);
  const afterText = after.clauseIndex == null ? undefined : to.clauseText.get(after.clauseIndex);
  if (beforeText && afterText) return beforeText === afterText;
  if (beforeText) return to.normalizedClauses.has(beforeText);
  if (afterText) return from.normalizedClauses.has(afterText);
  return false;
}

function side(item: CriterionResult | undefined, review: ComparedReview) {
  if (!item) return null;
  return {
    outcome: item.outcome,
    label: item.label,
    reason: item.reason ?? null,
    observed: item.observed ?? null,
    limit: item.limit ?? null,
    limitKind: item.limitKind ?? null,
    unit: item.unit ?? null,
    clauseIndex: item.clauseIndex ?? null,
    clauseTitle: item.clauseIndex == null ? null : (review.clauseTitle.get(item.clauseIndex) ?? null),
  };
}

function reviewView(review: ComparedReview) {
  return {
    versionId: String(review.versionId),
    versionNumber: review.versionNumber,
    reviewId: String(review.reviewId),
    finishedAt: review.finishedAt,
    criteriaSetVersion: review.criteriaSetVersion,
    policyRevision: review.policyRevision,
    industry: review.industry,
  };
}

const STATUS_ORDER = new Map(COMPARE_STATUSES.map((status, index) => [status, index]));

export async function compareContractVersions(
  orgId: string,
  contractId: string,
  query: { from?: string; to?: string },
) {
  if (!(await ContractModel.exists({ _id: contractId, orgId }))) {
    throw AppError.notFound('Không tìm thấy hợp đồng.');
  }
  const versions = await ContractVersionModel.find({ contractId })
    .sort({ versionNumber: -1 })
    .select('versionNumber')
    .lean();
  const find = (id: string) => {
    const version = versions.find((entry) => String(entry._id) === id);
    if (!version) throw AppError.notFound('Không tìm thấy phiên bản hợp đồng.');
    return version;
  };
  const to = query.to ? find(query.to) : versions[0];
  if (!to) throw AppError.notFound('Không tìm thấy phiên bản hợp đồng.');
  const from = query.from ? find(query.from) : versions.find((entry) => entry.versionNumber < to.versionNumber);
  if (!from) {
    throw AppError.conflict('Hợp đồng chưa có phiên bản trước để so sánh.', 'NO_PREVIOUS_VERSION');
  }
  if (from.versionNumber >= to.versionNumber) {
    throw AppError.badRequest('Phiên bản gốc phải cũ hơn phiên bản so sánh.');
  }

  const [before, after] = await Promise.all([
    loadVersionReview(contractId, orgId, from._id as Types.ObjectId, from.versionNumber),
    loadVersionReview(contractId, orgId, to._id as Types.ObjectId, to.versionNumber),
  ]);

  const basisChanges = {
    criteriaSet: before.criteriaSetVersion !== after.criteriaSetVersion,
    policy: before.policyRevision !== after.policyRevision,
    industry: before.industry !== after.industry,
  };
  const sameBasis = !basisChanges.criteriaSet && !basisChanges.policy && !basisChanges.industry;

  const beforeByKey = new Map(before.criteria.map((item) => [keyOf(item), item]));
  const afterByKey = new Map(after.criteria.map((item) => [keyOf(item), item]));
  const keys = [...new Set([...afterByKey.keys(), ...beforeByKey.keys()])];

  const summary = {
    resolved: 0,
    remaining: 0,
    improved: 0,
    new: 0,
    noLongerCheckable: 0,
    notComparable: 0,
    unchanged: 0,
    unstable: 0,
  };
  const items = keys.map((key) => {
    const a = beforeByKey.get(key);
    const b = afterByKey.get(key);
    const base = (b ?? a) as CriterionResult;
    const status = statusOf(a, b, sameBasis);
    const onlyIn = !a ? ('to' as const) : !b ? ('from' as const) : null;
    const isImproved = status === 'remaining' && a && b ? improved(a, b) : false;
    const changed = status === 'resolved' || status === 'new' || status === 'no_longer_checkable';
    const unstable = changed && a && b ? clauseUnchanged(a, b, before, after) : false;
    if (status === 'no_longer_checkable') summary.noLongerCheckable += 1;
    else if (status === 'not_comparable') summary.notComparable += 1;
    else summary[status] += 1;
    if (isImproved) summary.improved += 1;
    if (unstable) summary.unstable += 1;
    return {
      code: base.code,
      source: base.source,
      topic: base.topic,
      title: base.title,
      basisKind: base.basisKind,
      status,
      statusLabel: STATUS_LABELS[status],
      improved: isImproved,
      improvedLabel: isImproved ? IMPROVED_LABEL : null,
      unstable,
      unstableLabel: unstable ? UNSTABLE_LABEL : null,
      onlyIn,
      onlyInLabel: onlyIn && sameBasis ? ONLY_IN_LABELS[onlyIn] : null,
      from: side(a, before),
      to: side(b, after),
    };
  });
  items.sort(
    (x, y) =>
      (STATUS_ORDER.get(x.status) ?? 0) - (STATUS_ORDER.get(y.status) ?? 0) || x.topic.localeCompare(y.topic, 'vi'),
  );

  return {
    contractId,
    from: reviewView(before),
    to: reviewView(after),
    sameBasis,
    basisChanges,
    summary,
    items,
  };
}
