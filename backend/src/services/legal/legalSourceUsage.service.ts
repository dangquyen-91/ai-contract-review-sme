import { Types } from 'mongoose';
import { AppError } from '../../errors/AppError';
import { ChatMessageModel } from '../../models/chatMessage.model';
import { ContractDraftModel } from '../../models/contractDraft.model';
import { ContractProfileModel } from '../../models/contractProfile.model';
import { LegalKnowledgeChunkModel } from '../../models/legalKnowledgeChunk.model';
import { LegalSourceModel } from '../../models/legalSource.model';
import { RiskFindingModel } from '../../models/riskFinding.model';
import { bundleArticleRefs, verifyCriteriaSetArticleRefs, type ArticleRefStatus } from '../criteria/criteriaSet.service';
import { unitFinder } from '../criteria/criteriaSetLegalCheck.service';
import { getActiveCriteriaSet } from '../criteria/criteriaSetRelease.service';

const REQUIRED_CONTENT_SUFFIX = ' nội dung bắt buộc';

interface UsageCheck {
  code: string | null;
  title: string;
  kind: 'check' | 'required_content';
  unit: { id: string; title: string } | null;
}

interface UsageRef {
  article: number;
  clause: number | null;
  verifyText: string;
  status: ArticleRefStatus;
  checks: UsageCheck[];
}

async function criteriaSetUsage(sourceCode: string | null | undefined) {
  const registry = await getActiveCriteriaSet();
  const refs = sourceCode ? bundleArticleRefs(registry.bundle).filter(({ ref }) => ref.sourceCode === sourceCode) : [];
  const [results, units, profiles] = await Promise.all([
    verifyCriteriaSetArticleRefs(refs),
    unitFinder(registry),
    ContractProfileModel.find().select('code name').lean(),
  ]);
  const contractName = (code: string) => profiles.find((profile) => profile.code === code)?.name ?? code;

  const grouped = new Map<string, UsageRef>();
  for (const { checkCode, ref, status } of results) {
    const key = `${ref.article}:${ref.clause ?? ''}:${ref.verifyText}`;
    const entry = grouped.get(key) ?? { article: ref.article, clause: ref.clause ?? null, verifyText: ref.verifyText, status, checks: [] };
    const requiredFor = checkCode.endsWith(REQUIRED_CONTENT_SUFFIX) ? checkCode.slice(0, -REQUIRED_CONTENT_SUFFIX.length) : null;
    const check: UsageCheck = requiredFor
      ? { code: null, title: `Nội dung bắt buộc của ${contractName(requiredFor)}`, kind: 'required_content', unit: units.forContractType(requiredFor) }
      : {
          code: checkCode,
          title: registry.checks.find((item) => item.code === checkCode)?.title ?? checkCode,
          kind: 'check',
          unit: units.forCheck(checkCode),
        };
    if (!entry.checks.some((item) => item.code === check.code && item.title === check.title)) entry.checks.push(check);
    grouped.set(key, entry);
  }
  const items = [...grouped.values()].sort((a, b) => a.article - b.article || (a.clause ?? 0) - (b.clause ?? 0));
  return {
    version: registry.version,
    checkCount: new Set(results.filter(({ checkCode }) => !checkCode.endsWith(REQUIRED_CONTENT_SUFFIX)).map(({ checkCode }) => checkCode)).size,
    articleCount: new Set(items.map((item) => item.article)).size,
    problemCount: items.filter((item) => item.status !== 'verified').length,
    refs: items,
  };
}

async function reviewCitations(sourceId: Types.ObjectId, chunkIds: Types.ObjectId[]) {
  const [row] = await RiskFindingModel.aggregate<{ findings: number; reviews: number; accounts: number; lastAt: Date | null }>([
    {
      $match: {
        $or: [
          { 'citations.legalSourceId': sourceId },
          ...(chunkIds.length
            ? [{ 'citations.legalKnowledgeChunkId': { $in: chunkIds } }, { 'legalBasis.legalKnowledgeChunkIds': { $in: chunkIds } }]
            : []),
        ],
      },
    },
    { $group: { _id: null, findings: { $sum: 1 }, reviews: { $addToSet: '$reviewId' }, accounts: { $addToSet: '$orgId' }, lastAt: { $max: '$createdAt' } } },
    { $project: { _id: 0, findings: 1, reviews: { $size: '$reviews' }, accounts: { $size: '$accounts' }, lastAt: 1 } },
  ]);
  return row ?? { findings: 0, reviews: 0, accounts: 0, lastAt: null };
}

async function chatCitations(sourceId: Types.ObjectId, chunkIds: Types.ObjectId[]) {
  const [row] = await ChatMessageModel.aggregate<{ answers: number; contracts: number; accounts: number; lastAt: Date | null }>([
    {
      $match: {
        $or: [
          { 'legalSources.legalSourceId': sourceId },
          ...(chunkIds.length ? [{ 'legalSources.legalKnowledgeChunkId': { $in: chunkIds } }] : []),
        ],
      },
    },
    { $group: { _id: null, answers: { $sum: 1 }, contracts: { $addToSet: '$contractVersionId' }, accounts: { $addToSet: '$orgId' }, lastAt: { $max: '$createdAt' } } },
    { $project: { _id: 0, answers: 1, contracts: { $size: '$contracts' }, accounts: { $size: '$accounts' }, lastAt: 1 } },
  ]);
  return row ? { answers: row.answers, versions: row.contracts, accounts: row.accounts, lastAt: row.lastAt } : { answers: 0, versions: 0, accounts: 0, lastAt: null };
}

export async function getLegalSourceUsage(id: string) {
  const source = await LegalSourceModel.findById(id).select('code').lean();
  if (!source) throw AppError.notFound('Không tìm thấy văn bản pháp luật.');
  const chunkIds = (await LegalKnowledgeChunkModel.find({ legalSourceId: source._id }).select('_id').lean()).map((chunk) => chunk._id);
  const [criteriaSet, reviews, chats, drafts] = await Promise.all([
    criteriaSetUsage(source.code),
    reviewCitations(source._id, chunkIds),
    chatCitations(source._id, chunkIds),
    ContractDraftModel.countDocuments({ legalSourceIds: source._id }),
  ]);
  return { criteriaSet, reviews, chats, drafts };
}
