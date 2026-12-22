import { Types } from 'mongoose';
import { ContractModel } from '../../models/contract.model';
import { ContractVersionModel } from '../../models/contractVersion.model';
import { ReviewModel } from '../../models/review.model';
import { UserModel } from '../../models/user.model';
import { decryptField } from '../../utils/fieldEncryption';
import { compareContractVersions } from '../contract/versionCompare.service';
import type { CriterionResult } from '../playbook/reviewCriteria';

const APPROVAL_STATES = [
  'none',
  'submitted',
  'approved',
  'rejected',
  'withdrawn',
  'outdated',
] as const;
type ApprovalState = (typeof APPROVAL_STATES)[number];
const TOP_FAILED_LIMIT = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

type LeanApproval = {
  status: Exclude<ApprovalState, 'none' | 'outdated'>;
  versionId: Types.ObjectId;
  reviewId: Types.ObjectId;
  submittedBy?: Types.ObjectId | null;
  submittedAt?: Date | null;
  decidedBy?: Types.ObjectId | null;
  decidedAt?: Date | null;
  acceptedRisks?:
    | {
        code: string;
        source: string;
        title: string;
        note?: string | null;
        decidedBy: Types.ObjectId;
      }[]
    | null;
};
type LeanDecision = { code: string; source: string; decision: 'request_change' | 'accept_risk' };

const keyOf = (item: { source: string; code: string }) => `${item.source}:${item.code}`;
const isOpen = (item: CriterionResult) =>
  item.outcome === 'failed' || item.outcome === 'unverified';
const plain = (value: unknown) => (value == null ? null : String(decryptField(value)));
const rate = (part: number, whole: number) =>
  whole ? Math.round((part / whole) * 1000) / 10 : null;

async function personLookup(ids: (Types.ObjectId | null | undefined)[]) {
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

export async function getContractPortfolioReport(
  orgId: string,
  filters: { contractType?: string } = {},
  now = new Date(),
) {
  const contracts = await ContractModel.find({
    orgId,
    ownerType: 'organization',
    status: { $ne: 'unsupported' },
    ...(filters.contractType ? { type: filters.contractType } : {}),
  })
    .select('+issueDecisions +approval title type createdAt')
    .lean();
  const contractIds = contracts.map((contract) => contract._id);
  const [versions, reviews] = await Promise.all([
    ContractVersionModel.find({ contractId: { $in: contractIds } })
      .select('contractId versionNumber')
      .lean(),
    ReviewModel.find({ contractId: { $in: contractIds }, orgId, status: 'completed' })
      .sort({ finishedAt: -1 })
      .select('+criteria contractId versionId finishedAt')
      .lean(),
  ]);
  const latestReview = new Map<string, (typeof reviews)[number]>();
  for (const review of reviews) {
    if (!review.criteria?.length) continue;
    const key = String(review.versionId);
    if (!latestReview.has(key)) latestReview.set(key, review);
  }

  const overview = {
    contracts: contracts.length,
    reviewed: 0,
    approval: Object.fromEntries(APPROVAL_STATES.map((state) => [state, 0])) as Record<
      ApprovalState,
      number
    >,
    openIssues: 0,
    undecided: 0,
    requestChange: 0,
    acceptRisk: 0,
  };
  const pending: {
    contract: (typeof contracts)[number];
    versionNumber: number;
    approval: LeanApproval;
  }[] = [];
  const accepted: {
    contract: (typeof contracts)[number];
    versionNumber: number;
    approval: LeanApproval;
  }[] = [];
  const failedByType = new Map<
    string,
    { reviewed: number; criteria: Map<string, { item: CriterionResult; failed: number }> }
  >();
  const negotiationTargets: {
    contract: (typeof contracts)[number];
    from: string;
    to: string;
    fromNumber: number;
    toNumber: number;
  }[] = [];

  for (const contract of contracts) {
    const own = versions
      .filter((version) => String(version.contractId) === String(contract._id))
      .sort((a, b) => b.versionNumber - a.versionNumber);
    const current = own[0];
    if (!current) continue;
    const currentReview = latestReview.get(String(current._id));
    const approval = (contract.approval ?? null) as LeanApproval | null;
    const state: ApprovalState = !approval
      ? 'none'
      : !currentReview || String(approval.reviewId) !== String(currentReview._id)
        ? 'outdated'
        : approval.status;
    overview.approval[state] += 1;
    if (approval && state === 'submitted')
      pending.push({ contract, versionNumber: current.versionNumber, approval });
    if (approval && state === 'approved')
      accepted.push({ contract, versionNumber: current.versionNumber, approval });

    if (currentReview) {
      overview.reviewed += 1;
      const criteria = currentReview.criteria as CriterionResult[];
      const decisions = new Map(
        ((contract.issueDecisions ?? []) as LeanDecision[]).map((entry) => [keyOf(entry), entry]),
      );
      for (const issue of criteria.filter(isOpen)) {
        overview.openIssues += 1;
        const decision = decisions.get(keyOf(issue))?.decision;
        if (!decision) overview.undecided += 1;
        else if (decision === 'request_change') overview.requestChange += 1;
        else overview.acceptRisk += 1;
      }
      const type = contract.type ?? 'unknown';
      const bucket = failedByType.get(type) ?? { reviewed: 0, criteria: new Map() };
      bucket.reviewed += 1;
      for (const item of criteria.filter((entry) => entry.outcome === 'failed')) {
        const entry = bucket.criteria.get(keyOf(item)) ?? { item, failed: 0 };
        entry.failed += 1;
        bucket.criteria.set(keyOf(item), entry);
      }
      failedByType.set(type, bucket);
    }

    const reviewed = own.filter((version) => latestReview.has(String(version._id)));
    if (reviewed.length >= 2) {
      const first = reviewed[reviewed.length - 1];
      const last = reviewed[0];
      negotiationTargets.push({
        contract,
        from: String(first._id),
        to: String(last._id),
        fromNumber: first.versionNumber,
        toNumber: last.versionNumber,
      });
    }
  }

  const negotiationContracts = [];
  const resolvedByCriterion = new Map<
    string,
    { code: string; source: string; title: string; resolved: number; remaining: number }
  >();
  for (const target of negotiationTargets) {
    const comparison = await compareContractVersions(orgId, String(target.contract._id), {
      from: target.from,
      to: target.to,
    }).catch(() => null);
    if (!comparison) continue;
    let resolved = 0;
    let remaining = 0;
    let added = 0;
    let unstable = 0;
    for (const item of comparison.items) {
      if (item.status === 'resolved' && item.unstable) unstable += 1;
      else if (item.status === 'resolved') resolved += 1;
      else if (item.status === 'remaining') remaining += 1;
      else if (item.status === 'new') added += 1;
      if ((item.status === 'resolved' && !item.unstable) || item.status === 'remaining') {
        const entry = resolvedByCriterion.get(keyOf(item)) ?? {
          code: item.code,
          source: item.source,
          title: item.title,
          resolved: 0,
          remaining: 0,
        };
        if (item.status === 'resolved') entry.resolved += 1;
        else entry.remaining += 1;
        resolvedByCriterion.set(keyOf(item), entry);
      }
    }
    negotiationContracts.push({
      contractId: String(target.contract._id),
      title: target.contract.title,
      contractType: target.contract.type ?? null,
      fromVersionNumber: target.fromNumber,
      toVersionNumber: target.toNumber,
      sameBasis: comparison.sameBasis,
      resolved,
      remaining,
      new: added,
      resolvedWithoutClauseChange: unstable,
      resolvedRate: rate(resolved, resolved + remaining),
    });
  }
  const negotiationTotals = negotiationContracts.reduce(
    (sum, item) => ({
      resolved: sum.resolved + item.resolved,
      remaining: sum.remaining + item.remaining,
      new: sum.new + item.new,
      resolvedWithoutClauseChange:
        sum.resolvedWithoutClauseChange + item.resolvedWithoutClauseChange,
    }),
    { resolved: 0, remaining: 0, new: 0, resolvedWithoutClauseChange: 0 },
  );

  const person = await personLookup([
    ...pending.map(({ approval }) => approval.submittedBy),
    ...accepted.flatMap(({ approval }) => [
      approval.decidedBy,
      ...(approval.acceptedRisks ?? []).map((risk) => risk.decidedBy),
    ]),
  ]);
  const acceptedRisks = accepted.flatMap(({ contract, versionNumber, approval }) =>
    (approval.acceptedRisks ?? []).map((risk) => ({
      contractId: String(contract._id),
      title: contract.title,
      contractType: contract.type ?? null,
      versionNumber,
      code: risk.code,
      source: risk.source,
      criterion: risk.title,
      reason: plain(risk.note),
      decidedBy: person(risk.decidedBy),
      approvedBy: person(approval.decidedBy),
      approvedAt: approval.decidedAt ?? null,
    })),
  );
  const acceptedByCriterion = new Map<
    string,
    { code: string; source: string; title: string; contracts: number }
  >();
  for (const risk of acceptedRisks) {
    const entry = acceptedByCriterion.get(keyOf(risk)) ?? {
      code: risk.code,
      source: risk.source,
      title: risk.criterion,
      contracts: 0,
    };
    entry.contracts += 1;
    acceptedByCriterion.set(keyOf(risk), entry);
  }

  return {
    generatedAt: now,
    contractType: filters.contractType ?? null,
    overview,
    pendingApprovals: pending
      .map(({ contract, versionNumber, approval }) => ({
        contractId: String(contract._id),
        title: contract.title,
        contractType: contract.type ?? null,
        versionNumber,
        submittedBy: person(approval.submittedBy),
        submittedAt: approval.submittedAt ?? null,
        waitingDays: approval.submittedAt
          ? Math.floor((now.getTime() - new Date(approval.submittedAt).getTime()) / DAY_MS)
          : null,
      }))
      .sort((a, b) => (b.waitingDays ?? 0) - (a.waitingDays ?? 0)),
    acceptedRisks: {
      total: acceptedRisks.length,
      byCriterion: [...acceptedByCriterion.values()].sort((a, b) => b.contracts - a.contracts),
      items: acceptedRisks.sort(
        (a, b) => new Date(b.approvedAt ?? 0).getTime() - new Date(a.approvedAt ?? 0).getTime(),
      ),
    },
    topFailed: [...failedByType.entries()]
      .map(([contractType, bucket]) => ({
        contractType,
        reviewedContracts: bucket.reviewed,
        criteria: [...bucket.criteria.values()]
          .sort((a, b) => b.failed - a.failed || a.item.code.localeCompare(b.item.code))
          .slice(0, TOP_FAILED_LIMIT)
          .map(({ item, failed }) => ({
            code: item.code,
            source: item.source,
            topic: item.topic,
            title: item.title,
            failedContracts: failed,
            failedRate: rate(failed, bucket.reviewed),
          })),
      }))
      .sort((a, b) => b.reviewedContracts - a.reviewedContracts),
    negotiation: {
      contracts: negotiationContracts.length,
      ...negotiationTotals,
      resolvedRate: rate(
        negotiationTotals.resolved,
        negotiationTotals.resolved + negotiationTotals.remaining,
      ),
      byCriterion: [...resolvedByCriterion.values()]
        .map((entry) => ({
          ...entry,
          resolvedRate: rate(entry.resolved, entry.resolved + entry.remaining),
        }))
        .sort((a, b) => b.resolved + b.remaining - (a.resolved + a.remaining)),
      items: negotiationContracts,
    },
  };
}
