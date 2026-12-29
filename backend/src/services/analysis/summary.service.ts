import { AppError } from '../../errors/AppError';
import { ClauseModel } from '../../models/clause.model';
import { ContractModel } from '../../models/contract.model';
import { ContractVersionModel } from '../../models/contractVersion.model';
import { ReviewModel } from '../../models/review.model';
import { summarizeContract } from './contractSummarization.service';
import { claimStage, getCurrentVersion, getCurrentVersionWithText } from '../contract/contractVersion.service';
import { buildReviewContext } from '../contract/contractProfile.service';
import { createRedactor } from '../ai/redaction.service';

export async function generateContractSummary(
  orgId: string,
  contractId: string,
  reviewId: string,
  analysisFocus?: string,
  signal?: AbortSignal,
) {
  const contract = await ContractModel.findOne({ _id: contractId, orgId });
  if (!contract) {
    throw AppError.notFound('Không tìm thấy hợp đồng.');
  }

  const version = await getCurrentVersionWithText(contractId);
  if (version.segmentationStatus !== 'completed') {
    throw AppError.badRequest('Hợp đồng chưa được tách điều khoản.');
  }
  // Use the industry pinned on the review, as risk detection does, so both stages describe the same context.
  const pinned = await ReviewModel.findById(reviewId).select('industry').lean();
  const reviewContext = await buildReviewContext(contract, { industry: pinned?.industry });
  const redactor = createRedactor(version.extractedText ?? '', reviewContext.redactionPolicy);

  const claimed = await claimStage(version._id, 'summary', {
    requireSegmented: true,
    set: analysisFocus ? { analysisFocus } : {},
    reviewId,
  });
  if (!claimed) {
    throw AppError.conflict('Hợp đồng đang được tóm tắt hoặc tách lại điều khoản.');
  }

  try {
    const clauses = await ClauseModel.find({ contractVersionId: version._id, reviewId }).sort({ index: 1 });
    if (clauses.length === 0) {
      throw AppError.badRequest('Hợp đồng không có điều khoản để tóm tắt.');
    }

    const summary = await summarizeContract(
      reviewContext,
      clauses.map((c) => ({ index: c.index, text: c.text, startOffset: c.startOffset })),
      claimed.analysisFocus ?? undefined,
      redactor,
      signal,
    );
    signal?.throwIfAborted();

    await ContractVersionModel.updateOne(
      { _id: version._id },
      {
        $set: {
          summaryPoints: summary.points,
          summarySources: summary.sources,
          summaryContext: { contractType: reviewContext.profileCode, industryName: reviewContext.industryName },
          summaryStatus: 'completed',
        },
        $unset: { summaryError: '' },
      },
    );
  } catch (err) {
    await ContractVersionModel.updateOne(
      { _id: version._id },
      {
        $set: {
          summaryStatus: 'failed',
          summaryError: err instanceof Error ? err.message : 'Summarization failed',
        },
      },
    );
    throw err;
  }

  const updatedVersion = await getCurrentVersion(contractId);
  return { ...contract.toObject(), currentVersion: updatedVersion.toObject() };
}
