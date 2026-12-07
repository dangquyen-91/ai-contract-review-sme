// A labor contract whose current version is already split into clauses, for the tests of the
// review stages that run after segmentation (PIPE-03 and the results of RES-01 to RES-05).
const mongoose = require('mongoose');
const contracts = require('./contracts');
const { ClauseModel } = require('../../dist/models/clause.model');
const { RiskFindingModel } = require('../../dist/models/riskFinding.model');

/** Clause texts of the contract, with the taxonomy code each one is classified as. */
const CLAUSES = [
  ['other', 'HỢP ĐỒNG LAO ĐỘNG giữa Công ty TNHH Minh Tâm và Ông Nguyễn Văn An.'],
  ['subject_scope', 'Điều 1. Người lao động làm nhân viên kinh doanh tại TP. Hồ Chí Minh.'],
  ['wages', 'Điều 2. Mức lương 15.000.000 đồng mỗi tháng, trả chậm nhất vào ngày 05 hằng tháng.'],
  ['termination', 'Điều 3. Công ty được đơn phương chấm dứt hợp đồng bất cứ lúc nào mà không cần báo trước.'],
];
const TEXT = CLAUSES.map(([, text]) => text).join('\n');

const start = () => contracts.start();

/** A personal labor contract (employee side) with its clauses stored for one review. */
async function segmentedContract({ clauses = CLAUSES, version: versionFields = {}, space: givenSpace } = {}) {
  const space = givenSpace ?? (await contracts.personal());
  const { contract, version } = await contracts.addContract(space, {
    text: TEXT,
    version: { segmentationStatus: 'completed', ...versionFields },
  });
  const reviewId = new mongoose.Types.ObjectId();
  let offset = 0;
  const stored = [];
  for (const [index, [code, text]] of clauses.entries()) {
    stored.push(
      await ClauseModel.create({
        contractVersionId: version._id,
        reviewId,
        orgId: space.id,
        index,
        title: text.split('.')[0],
        text,
        startOffset: offset,
        endOffset: offset + text.length,
        clauseType: code,
        summary: text,
      }),
    );
    offset += text.length + 1;
  }
  return { space, contract, version, reviewId, clauses: stored };
}

/** Marks the clauses' review as the completed result of the version. */
const completeReview = (ctx, fields = {}) =>
  contracts.ReviewModel.create({
    _id: ctx.reviewId,
    orgId: ctx.space.id,
    contractId: ctx.contract._id,
    versionId: ctx.version._id,
    requestedBy: ctx.space.owner._id,
    idempotencyKey: `result-${ctx.reviewId}`,
    usageRunId: new mongoose.Types.ObjectId(),
    status: 'completed',
    finishedAt: new Date(),
    ...fields,
  });
/** Stores a failed-check finding of the review on clause `clauseIndex` (none for the whole contract). */
const addFinding = (ctx, { clauseIndex, ...fields } = {}) =>
  RiskFindingModel.create({
    contractVersionId: ctx.version._id,
    reviewId: ctx.reviewId,
    orgId: ctx.space.id,
    clauseId: clauseIndex === undefined ? null : ctx.clauses[clauseIndex]._id,
    findingType: 'clause_risk',
    checkCode: 'TL-02',
    checkGroup: 'clarity',
    outcome: 'failed',
    label: 'Chưa rõ ràng',
    title: 'Thời điểm trả lương chưa rõ',
    detectedBy: 'playbook',
    ...fields,
  });

module.exports = { ...contracts, mongoose, start, segmentedContract, completeReview, addFinding, CLAUSES, TEXT, ClauseModel, RiskFindingModel };
