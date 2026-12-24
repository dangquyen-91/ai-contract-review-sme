import { createHash } from 'crypto';
import { Types } from 'mongoose';
import { AppError } from '../../errors/AppError';
import { ClauseModel } from '../../models/clause.model';
import { ContractModel, IssueDecision } from '../../models/contract.model';
import { ContractVersionModel } from '../../models/contractVersion.model';
import { ReviewModel } from '../../models/review.model';
import { UserModel } from '../../models/user.model';
import { decryptField } from '../../utils/fieldEncryption';
import type { CriterionResult } from '../playbook/reviewCriteria';
import { decisionFor, issueKeys, keyOf, openIssuesOf, OpenIssue, PolicyLink } from './openIssues';
import { normalizeClause } from './versionCompare.service';

export { keyOf } from './openIssues';

export const DECISION_LABELS: Record<IssueDecision, string> = {
  request_change: 'Đề nghị sửa đổi',
  accept_risk: 'Chấp nhận rủi ro',
};

const APPROVAL_LABELS = {
  none: 'Chưa gửi duyệt',
  submitted: 'Đang chờ duyệt',
  approved: 'Đã duyệt nội bộ',
  rejected: 'Bị từ chối',
  withdrawn: 'Đã rút lại do quyết định thay đổi',
  outdated: 'Hết hiệu lực do có phiên bản hoặc lượt rà soát mới',
} as const;
type ApprovalState = keyof typeof APPROVAL_LABELS;

const NEEDS_REVIEW_LABEL = 'Cần xem lại: giá trị hoặc điều khoản đã thay đổi kể từ khi quyết định';

export interface IssueActor {
  userId: string;
  role: string;
  orgId: string;
}

export interface StoredDecision {
  code: string;
  source: CriterionResult['source'];
  title: string;
  decision: IssueDecision;
  note?: string | null;
  decidedBy: Types.ObjectId;
  decidedAt: Date;
  versionId: Types.ObjectId;
  reviewId: Types.ObjectId;
  observed?: unknown;
  clauseFingerprint?: string | null;
  proposal?: {
    revisedText?: string | null;
    reason?: string | null;
    editedBy: Types.ObjectId;
    editedAt: Date;
  } | null;
}

interface StoredApproval {
  status: 'submitted' | 'approved' | 'rejected' | 'withdrawn';
  versionId: Types.ObjectId;
  reviewId: Types.ObjectId;
  submittedBy?: Types.ObjectId | null;
  submittedAt?: Date | null;
  decidedBy?: Types.ObjectId | null;
  decidedAt?: Date | null;
  note?: string | null;
  acceptedRisks?:
    | {
        code: string;
        source: string;
        title: string;
        note?: string | null;
        decidedBy: Types.ObjectId;
      }[]
    | null;
}

const fingerprint = (text: string | undefined) =>
  text ? createHash('sha256').update(normalizeClause(text)).digest('hex').slice(0, 32) : null;
const sameValue = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const plain = (value: unknown) => (value == null ? null : String(decryptField(value)));

export async function loadState(orgId: string, contractId: string) {
  const contract = await ContractModel.findOne({ _id: contractId, orgId })
    .select('+issueDecisions +approval ownerType orgId title')
    .lean();
  if (!contract) throw AppError.notFound('Không tìm thấy hợp đồng.');
  const versions = await ContractVersionModel.find({ contractId })
    .sort({ versionNumber: -1 })
    .select('versionNumber')
    .lean();
  const version = versions[0];
  if (!version) throw AppError.notFound('Không tìm thấy phiên bản hợp đồng.');
  const review = await ReviewModel.findOne({
    contractId,
    orgId,
    versionId: version._id,
    status: 'completed',
  })
    .sort({ finishedAt: -1 })
    .select('+criteria +policySnapshot finishedAt')
    .lean();
  const criteria = (review?.criteria ?? []) as CriterionResult[];
  const clauses =
    review && criteria.length
      ? await ClauseModel.find({ reviewId: review._id }).select('index text').lean()
      : [];
  const clauseFingerprints = new Map(
    clauses.map((clause) => [clause.index, fingerprint(String(decryptField(clause.text)))]),
  );
  return {
    contract,
    version,
    versionNumbers: new Map(versions.map((entry) => [String(entry._id), entry.versionNumber])),
    review: review && criteria.length ? review : null,
    unavailableReason: !review ? 'NOT_REVIEWED' : criteria.length ? null : 'CRITERIA_UNAVAILABLE',
    issues: openIssuesOf(criteria, (review?.policySnapshot?.rules ?? []) as PolicyLink[]),
    clauseFingerprints,
    decisions: (contract.issueDecisions ?? []) as StoredDecision[],
    approval: (contract.approval ?? null) as StoredApproval | null,
  };
}

export type State = Awaited<ReturnType<typeof loadState>>;

export const decisionOf = (state: State, issue: OpenIssue) => decisionFor(state.decisions, issue);

function clauseFingerprintOf(state: State, issue: CriterionResult) {
  return issue.clauseIndex == null
    ? null
    : (state.clauseFingerprints.get(issue.clauseIndex) ?? null);
}

export function needsReview(state: State, issue: CriterionResult, decision: StoredDecision) {
  if (!state.review || String(decision.reviewId) === String(state.review._id)) return false;
  return (
    !sameValue(decision.observed, issue.observed) ||
    (decision.clauseFingerprint ?? null) !== clauseFingerprintOf(state, issue)
  );
}

function readiness(state: State) {
  const counts = {
    total: state.issues.length,
    undecided: 0,
    requestChange: 0,
    acceptRisk: 0,
    needsReview: 0,
  };
  for (const issue of state.issues) {
    const decision = decisionOf(state, issue);
    if (!decision) counts.undecided += 1;
    else if (decision.decision === 'request_change') counts.requestChange += 1;
    else counts.acceptRisk += 1;
    if (decision && needsReview(state, issue, decision)) counts.needsReview += 1;
  }
  return {
    ...counts,
    ready:
      Boolean(state.review) &&
      counts.undecided === 0 &&
      counts.requestChange === 0 &&
      counts.needsReview === 0,
  };
}

function approvalState(state: State): ApprovalState {
  if (!state.approval) return 'none';
  if (!state.review || String(state.approval.reviewId) !== String(state.review._id))
    return 'outdated';
  return state.approval.status;
}

async function userNames(ids: (Types.ObjectId | null | undefined)[]) {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  const users = unique.length
    ? await UserModel.find({ _id: { $in: unique } })
        .select('name')
        .lean()
    : [];
  const names = new Map(users.map((user) => [String(user._id), user.name]));
  return (id: Types.ObjectId | null | undefined) =>
    id ? { id: String(id), name: names.get(String(id)) ?? null } : null;
}

async function view(state: State) {
  const person = await userNames([
    ...state.decisions.map((decision) => decision.decidedBy),
    state.approval?.submittedBy,
    state.approval?.decidedBy,
  ]);
  const decisionView = (decision: StoredDecision) => ({
    decision: decision.decision,
    label: DECISION_LABELS[decision.decision],
    note: plain(decision.note),
    decidedBy: person(decision.decidedBy),
    decidedAt: decision.decidedAt,
    versionNumber: state.versionNumbers.get(String(decision.versionId)) ?? null,
  });
  const openKeys = new Set(state.issues.flatMap(issueKeys));
  const issues = state.issues.map((issue) => {
    const decision = decisionOf(state, issue);
    const review = decision ? needsReview(state, issue, decision) : false;
    return {
      code: issue.code,
      source: issue.source,
      topic: issue.topic,
      title: issue.title,
      outcome: issue.outcome,
      label: issue.label,
      reason: issue.reason ?? null,
      observed: issue.observed ?? null,
      limit: issue.limit ?? null,
      unit: issue.unit ?? null,
      clauseIndex: issue.clauseIndex ?? null,
      alsoFailed: (issue.absorbed ?? []).map((item) => ({
        code: item.code,
        source: item.source,
        title: item.title,
        label: item.label,
        limit: item.limit ?? null,
        limitKind: item.limitKind ?? null,
        unit: item.unit ?? null,
        policyReason: item.policyReason ?? null,
      })),
      decision: decision
        ? {
            ...decisionView(decision),
            carried: String(decision.reviewId) !== String(state.review?._id),
            needsReview: review,
            needsReviewLabel: review ? NEEDS_REVIEW_LABEL : null,
          }
        : null,
    };
  });
  const closed = state.review
    ? state.decisions
        .filter((decision) => !openKeys.has(keyOf(decision)))
        .map((decision) => ({
          code: decision.code,
          source: decision.source,
          title: decision.title,
          ...decisionView(decision),
        }))
    : [];
  const status = approvalState(state);
  const approval = state.approval;
  return {
    contractId: String(state.contract._id),
    ownerType: state.contract.ownerType,
    versionId: String(state.version._id),
    versionNumber: state.version.versionNumber,
    reviewId: state.review ? String(state.review._id) : null,
    available: Boolean(state.review),
    unavailableReason: state.unavailableReason,
    readiness: readiness(state),
    issues,
    closed,
    approval:
      state.contract.ownerType === 'organization'
        ? {
            status,
            label: APPROVAL_LABELS[status],
            versionNumber: approval
              ? (state.versionNumbers.get(String(approval.versionId)) ?? null)
              : null,
            submittedBy: person(approval?.submittedBy),
            submittedAt: approval?.submittedAt ?? null,
            decidedBy: person(approval?.decidedBy),
            decidedAt: approval?.decidedAt ?? null,
            note: plain(approval?.note),
            acceptedRisks: (approval?.acceptedRisks ?? []).map((risk) => ({
              code: risk.code,
              source: risk.source,
              title: risk.title,
              note: plain(risk.note),
              decidedBy: person(risk.decidedBy),
            })),
          }
        : null,
  };
}

export async function getContractIssues(orgId: string, contractId: string) {
  return view(await loadState(orgId, contractId));
}

export function requireReview(state: State) {
  if (state.review) return state.review;
  throw state.unavailableReason === 'CRITERIA_UNAVAILABLE'
    ? AppError.conflict(
        'Lượt rà soát của phiên bản hiện tại chưa có bảng tiêu chí. Vui lòng rà soát lại.',
        'CRITERIA_UNAVAILABLE',
      )
    : AppError.conflict(
        'Phiên bản hiện tại chưa có lượt rà soát hoàn thành.',
        'VERSION_NOT_REVIEWED',
      );
}

function lockedByApproval(state: State) {
  if (approvalState(state) === 'approved') {
    throw AppError.conflict(
      'Phiên bản này đã được duyệt nội bộ nên không thể đổi quyết định.',
      'APPROVAL_LOCKED',
    );
  }
}

async function saveDecisions(state: State, decisions: StoredDecision[], withdraw: boolean) {
  const update: Record<string, unknown> = { issueDecisions: decisions };
  if (withdraw && state.approval) update['approval.status'] = 'withdrawn';
  await ContractModel.updateOne({ _id: state.contract._id }, { $set: update });
}

export async function decideIssue(
  actor: IssueActor,
  contractId: string,
  code: string,
  input: { source: CriterionResult['source']; decision: IssueDecision; note?: string },
) {
  const state = await loadState(actor.orgId, contractId);
  const review = requireReview(state);
  lockedByApproval(state);
  const issue = state.issues.find((item) => item.code === code && item.source === input.source);
  if (!issue) {
    throw AppError.conflict(
      'Tiêu chí này không phải là vấn đề cần xử lý của phiên bản hiện tại.',
      'ISSUE_NOT_OPEN',
    );
  }
  const note = input.note?.trim() || undefined;
  if (input.decision === 'accept_risk' && !note) {
    throw AppError.badRequest('Vui lòng ghi lý do chấp nhận rủi ro.', 'ACCEPT_REASON_REQUIRED');
  }
  const decision: StoredDecision = {
    code: issue.code,
    source: issue.source,
    title: issue.title,
    decision: input.decision,
    note,
    decidedBy: new Types.ObjectId(actor.userId),
    decidedAt: new Date(),
    versionId: state.version._id as Types.ObjectId,
    reviewId: review._id as Types.ObjectId,
    observed: issue.observed ?? null,
    clauseFingerprint: clauseFingerprintOf(state, issue),
    proposal:
      input.decision === 'request_change'
        ? decisionOf(state, issue)?.proposal
        : undefined,
  };
  const keys = issueKeys(issue);
  const decisions = [...state.decisions.filter((entry) => !keys.includes(keyOf(entry))), decision];
  await saveDecisions(state, decisions, approvalState(state) === 'submitted');
  return {
    result: await getContractIssues(actor.orgId, contractId),
    title: state.contract.title,
    issue,
  };
}

export async function clearIssueDecision(
  actor: IssueActor,
  contractId: string,
  code: string,
  source: CriterionResult['source'],
) {
  const state = await loadState(actor.orgId, contractId);
  lockedByApproval(state);
  const key = keyOf({ source, code });
  const issue = state.issues.find((item) => keyOf(item) === key);
  const keys = issue ? issueKeys(issue) : [key];
  if (!state.decisions.some((entry) => keys.includes(keyOf(entry)))) {
    throw AppError.notFound('Không tìm thấy quyết định cho tiêu chí này.');
  }
  const decisions = state.decisions.filter((entry) => !keys.includes(keyOf(entry)));
  await saveDecisions(state, decisions, approvalState(state) === 'submitted');
  return { result: await getContractIssues(actor.orgId, contractId), title: state.contract.title };
}

function requireOrganization(state: State) {
  if (state.contract.ownerType !== 'organization') {
    throw AppError.forbidden(
      'Chỉ hợp đồng của tổ chức mới có bước duyệt nội bộ.',
      'APPROVAL_ORGANIZATION_ONLY',
    );
  }
}

function requireReady(state: State) {
  const ready = readiness(state);
  if (!ready.ready) {
    throw AppError.conflict(
      'Chưa thể duyệt: mọi vấn đề phải có quyết định, không còn mục đề nghị sửa đổi và không còn quyết định cần xem lại.',
      'ISSUES_NOT_READY',
      {
        undecided: ready.undecided,
        requestChange: ready.requestChange,
        needsReview: ready.needsReview,
      },
    );
  }
}

export async function submitApproval(actor: IssueActor, contractId: string) {
  const state = await loadState(actor.orgId, contractId);
  requireOrganization(state);
  const review = requireReview(state);
  const status = approvalState(state);
  if (status === 'submitted' || status === 'approved') {
    throw AppError.conflict(
      `Phiên bản này ${APPROVAL_LABELS[status].toLowerCase()}.`,
      'APPROVAL_ALREADY_' + status.toUpperCase(),
    );
  }
  requireReady(state);
  await ContractModel.updateOne(
    { _id: state.contract._id },
    {
      $set: {
        approval: {
          status: 'submitted',
          versionId: state.version._id,
          reviewId: review._id,
          submittedBy: new Types.ObjectId(actor.userId),
          submittedAt: new Date(),
        },
      },
    },
  );
  return { result: await getContractIssues(actor.orgId, contractId), title: state.contract.title };
}

export async function decideApproval(
  actor: IssueActor,
  contractId: string,
  outcome: 'approved' | 'rejected',
  note?: string,
) {
  const state = await loadState(actor.orgId, contractId);
  requireOrganization(state);
  const review = requireReview(state);
  const status = approvalState(state);
  const trimmed = note?.trim() || undefined;
  if (outcome === 'rejected') {
    if (status !== 'submitted')
      throw AppError.conflict(
        'Chỉ từ chối được phiên bản đang chờ duyệt.',
        'APPROVAL_NOT_SUBMITTED',
      );
    if (!trimmed)
      throw AppError.badRequest('Vui lòng ghi lý do từ chối.', 'REJECT_REASON_REQUIRED');
  } else {
    if (status === 'approved')
      throw AppError.conflict('Phiên bản này đã được duyệt nội bộ.', 'APPROVAL_ALREADY_APPROVED');
    requireReady(state);
  }
  const acceptedRisks =
    outcome === 'approved'
      ? state.issues.flatMap((issue) => {
          const decision = decisionOf(state, issue);
          return decision
            ? [
                {
                  code: issue.code,
                  source: issue.source,
                  title: issue.title,
                  note: plain(decision.note) ?? undefined,
                  decidedBy: decision.decidedBy,
                },
              ]
            : [];
        })
      : undefined;
  const submitted = status === 'submitted' ? state.approval : null;
  const now = new Date();
  await ContractModel.updateOne(
    { _id: state.contract._id },
    {
      $set: {
        approval: {
          status: outcome,
          versionId: state.version._id,
          reviewId: review._id,
          submittedBy: submitted?.submittedBy ?? new Types.ObjectId(actor.userId),
          submittedAt: submitted?.submittedAt ?? now,
          decidedBy: new Types.ObjectId(actor.userId),
          decidedAt: now,
          note: trimmed,
          acceptedRisks,
        },
      },
    },
  );
  return { result: await getContractIssues(actor.orgId, contractId), title: state.contract.title };
}
