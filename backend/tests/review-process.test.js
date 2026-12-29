// Unit test cases for PIPE-01 processReview (UTCID01–UTCID10 in the test-case sheet).
// The three AI stages are replaced by fakes; the worker logic around them is real.
jest.mock('../dist/services/analysis/clause.service', () => ({
  ...jest.requireActual('../dist/services/analysis/clause.service'),
  segmentClauses: jest.fn(async () => undefined),
}));
jest.mock('../dist/services/analysis/summary.service', () => ({
  ...jest.requireActual('../dist/services/analysis/summary.service'),
  generateContractSummary: jest.fn(async () => undefined),
}));
jest.mock('../dist/services/playbook/playbookReview.service', () => ({
  ...jest.requireActual('../dist/services/playbook/playbookReview.service'),
  runPlaybookReview: jest.fn(async () => undefined),
}));
const {
  start, stop, readyContract, reviewInput, storedReview, periodById, ReviewModel, ContractVersionModel, UsageRunModel,
} = require('./helpers/reviews');
const { AppError } = require('../dist/errors/AppError');
const { segmentClauses } = require('../dist/services/analysis/clause.service');
const { generateContractSummary } = require('../dist/services/analysis/summary.service');
const { runPlaybookReview } = require('../dist/services/playbook/playbookReview.service');
const { startReview } = require('../dist/services/review/review.service');
const { processReview } = require('../dist/services/review/reviewWorker.service');

beforeAll(start);
afterAll(stop);

/** Starts a review and returns the job the worker would receive (first attempt by default). */
async function queuedJob({ attemptsMade = 0, ready: readyFields, review: reviewFields } = {}) {
  const ready = await readyContract(readyFields);
  const { review } = await startReview(reviewInput(ready));
  if (reviewFields) await ReviewModel.updateOne({ _id: review._id }, { $set: reviewFields });
  const run = await UsageRunModel.findOne({ orgId: ready.space.id });
  const job = {
    data: { reviewId: String(review._id), orgId: ready.space.id, usageRunId: run.id },
    attemptsMade,
    opts: { attempts: 2 },
    updateProgress: jest.fn(async () => undefined),
  };
  return { ready, job, reviewId: String(review._id), run };
}
const reviewOf = (id) => ReviewModel.findById(id).lean();
const llmBusy = () => new AppError('LLM service is temporarily unavailable', 503);

test('UTCID01: all three stages run and the review completes with its result and charge', async () => {
  const { ready, job, reviewId } = await queuedJob();
  await processReview(job);
  const review = await reviewOf(reviewId);
  expect(review).toMatchObject({
    status: 'completed',
    stages: { segmentation: 'completed', summary: 'completed', riskDetection: 'completed' },
    result: { clauseCount: 0, findings: [] },
  });
  expect(review.activeLock).toBeUndefined();
  expect(review.finishedAt).toBeInstanceOf(Date);
  expect(segmentClauses).toHaveBeenCalledTimes(1);
  expect(await periodById(ready.plan)).toMatchObject({ analysisUsed: 2, analysisReserved: 0 });
});

test('UTCID02: a retried review skips the stage that already completed', async () => {
  const { job, reviewId } = await queuedJob({ review: { 'stages.segmentation': 'completed' } });
  await processReview(job);
  expect(segmentClauses).not.toHaveBeenCalled();
  expect(generateContractSummary).toHaveBeenCalledTimes(1);
  expect(runPlaybookReview).toHaveBeenCalledTimes(1);
  expect((await reviewOf(reviewId)).status).toBe('completed');
});

test('UTCID03: a failure on the first attempt is recorded and the job is retried later', async () => {
  const { ready, job, reviewId } = await queuedJob();
  generateContractSummary.mockRejectedValueOnce(llmBusy());
  await expect(processReview(job)).rejects.toThrow('LLM service is temporarily unavailable');
  expect(await reviewOf(reviewId)).toMatchObject({
    status: 'running',
    errorCode: 'AI_OVERLOADED',
    stageDetail: 'Đang thử lại sau lỗi',
    stages: { summary: 'failed' },
  });
  expect((await periodById(ready.plan)).analysisReserved).toBe(2);
});

test('UTCID04: a failure on the last attempt fails the review, keeps the finished part and returns the units', async () => {
  const { ready, job, reviewId } = await queuedJob({ attemptsMade: 1 });
  generateContractSummary.mockRejectedValueOnce(llmBusy());
  await expect(processReview(job)).rejects.toThrow();
  const review = await reviewOf(reviewId);
  expect(review).toMatchObject({
    status: 'failed',
    errorCode: 'AI_OVERLOADED',
    stages: { segmentation: 'completed', summary: 'failed', riskDetection: 'completed' },
    result: { partial: true, summaryPoints: [] },
  });
  expect(review.activeLock).toBeUndefined();
  expect(await periodById(ready.plan)).toMatchObject({ analysisUsed: 0, analysisReserved: 0 });
});

test('UTCID05: a review cancelled before it starts ends as cancelled and returns the units', async () => {
  const { ready, job, reviewId } = await queuedJob({ review: { cancelRequested: true } });
  await expect(processReview(job)).rejects.toThrow('Yêu cầu rà soát đã được hủy.');
  expect(await reviewOf(reviewId)).toMatchObject({ status: 'cancelled', errorCode: 'CANCELLED' });
  expect(segmentClauses).not.toHaveBeenCalled();
  expect((await periodById(ready.plan)).analysisReserved).toBe(0);
});

test('UTCID06: a review that already finished is left unchanged', async () => {
  const { job, reviewId } = await queuedJob({ review: { status: 'completed' } });
  await processReview(job);
  expect(segmentClauses).not.toHaveBeenCalled();
  expect(job.updateProgress).not.toHaveBeenCalled();
  expect((await reviewOf(reviewId)).status).toBe('completed');
});

test('UTCID07: a contract whose text could not be read fails without retrying', async () => {
  const { ready, job, reviewId } = await queuedJob();
  await ContractVersionModel.updateOne({ _id: ready.version._id }, { $set: { extractionStatus: 'failed' } });
  await expect(processReview(job)).rejects.toThrow('Chưa đọc được nội dung hợp đồng. Vui lòng tải lại tệp.');
  expect(await reviewOf(reviewId)).toMatchObject({ status: 'failed', errorCode: 'EXTRACTION_FAILED' });
  expect((await periodById(ready.plan)).analysisReserved).toBe(0);
});

test('UTCID08: units whose hold expired before processing fail the review', async () => {
  const { job, reviewId, run } = await queuedJob();
  await UsageRunModel.updateOne({ _id: run._id }, { $set: { leaseExpiresAt: new Date(Date.now() - 1000) } });
  await expect(processReview(job)).rejects.toThrow(
    'Lượt đã giữ hết hạn trước khi bắt đầu xử lý. Vui lòng gửi lại yêu cầu rà soát.',
  );
  expect(await reviewOf(reviewId)).toMatchObject({ status: 'failed', errorCode: 'CREDIT_EXPIRED' });
  expect(segmentClauses).not.toHaveBeenCalled();
});

test('UTCID09: a contract deleted during a stage fails at once even on the first attempt', async () => {
  const { ready, job, reviewId } = await queuedJob();
  segmentClauses.mockRejectedValueOnce(AppError.notFound('Không tìm thấy hợp đồng.'));
  await expect(processReview(job)).rejects.toThrow('Không tìm thấy hợp đồng.');
  expect(await reviewOf(reviewId)).toMatchObject({
    status: 'failed',
    errorCode: 'CONTRACT_DELETED',
    stages: { segmentation: 'failed' },
  });
  expect((await periodById(ready.plan)).analysisReserved).toBe(0);
});

test('UTCID10: a job run again after its charge succeeded only rebuilds the result', async () => {
  const { ready, job, reviewId } = await queuedJob();
  await processReview(job);
  await ReviewModel.updateOne({ _id: reviewId }, { $set: { status: 'running' }, $unset: { result: '' } });
  segmentClauses.mockClear();
  await processReview(job);
  expect(segmentClauses).not.toHaveBeenCalled();
  expect(await reviewOf(reviewId)).toMatchObject({ status: 'completed', result: { clauseCount: 0 } });
  expect(await periodById(ready.plan)).toMatchObject({ analysisUsed: 2, analysisReserved: 0 });
});

const RETAIL = { contractType: 'labor', industryName: 'Bán lẻ' };
const summaryWithContext = (versionId, summaryContext) =>
  generateContractSummary.mockImplementationOnce(async () => {
    await ContractVersionModel.updateOne({ _id: versionId }, { $set: { summaryPoints: ['Ý tóm tắt.'], summaryContext } });
  });

test('UTCID11: the result keeps the contract type and industry the summary was written for', async () => {
  const { ready, job, reviewId } = await queuedJob();
  summaryWithContext(ready.version._id, RETAIL);
  await processReview(job);
  expect((await reviewOf(reviewId)).result).toMatchObject({ summaryPoints: ['Ý tóm tắt.'], summaryContext: RETAIL });
});

test('UTCID12: a failed re-review restores the summary context of the previous completed review', async () => {
  const { ready, job } = await queuedJob({ attemptsMade: 1 });
  await storedReview(ready, {
    status: 'completed',
    finishedAt: new Date(Date.now() - 60_000),
    result: { clauseCount: 0, summaryPoints: ['Ý cũ.'], summaryContext: RETAIL, findings: [] },
  });
  generateContractSummary.mockImplementationOnce(async () => {
    await ContractVersionModel.updateOne(
      { _id: ready.version._id },
      { $set: { summaryContext: { contractType: 'labor', industryName: 'Xây dựng' } } },
    );
    throw llmBusy();
  });
  await expect(processReview(job)).rejects.toThrow();
  const version = await ContractVersionModel.findById(ready.version._id).lean();
  expect(version).toMatchObject({ summaryPoints: ['Ý cũ.'], summaryContext: RETAIL });
});
