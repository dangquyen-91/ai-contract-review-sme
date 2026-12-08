// Unit test cases for REV-05 cancelReview (UTCID01–UTCID06 in the test-case sheet).
const {
  start, stop, readyContract, reviewInput, storedReview, setJob, jobOf, jobs, periodById, personal, expectError, ReviewModel,
} = require('./helpers/reviews');
const { startReview, cancelReview } = require('../dist/services/review/review.service');

beforeAll(start);
afterAll(stop);
const FINISHED = 'Yêu cầu rà soát đã kết thúc.';

/** A review started through startReview, so its units are reserved on the plan. */
async function startedReview() {
  const ready = await readyContract();
  const { review } = await startReview(reviewInput(ready));
  return { ready, reviewId: String(review._id) };
}

test('UTCID01: a queued review is cancelled, its job removed and its units returned', async () => {
  const { ready, reviewId } = await startedReview();
  expect((await periodById(ready.plan)).analysisReserved).toBe(2);
  const review = await cancelReview(ready.space.id, reviewId);
  expect(review).toMatchObject({ status: 'cancelled', errorCode: 'CANCELLED', error: 'Yêu cầu rà soát đã được hủy.' });
  expect(jobOf(reviewId).removed).toBe(true);
  expect((await periodById(ready.plan)).analysisReserved).toBe(0);
  expect((await ReviewModel.findById(reviewId)).activeLock).toBeUndefined();
});

test('UTCID02: a review that is being processed is asked to stop and keeps its units until the worker ends', async () => {
  const { ready, reviewId } = await startedReview();
  await ReviewModel.updateOne({ _id: reviewId }, { $set: { status: 'running' } });
  setJob(reviewId, 'active');
  const review = await cancelReview(ready.space.id, reviewId);
  expect(review).toMatchObject({ status: 'running', cancelRequested: true });
  expect((await periodById(ready.plan)).analysisReserved).toBe(2);
});

test('UTCID03: a queued review whose job no longer exists is cancelled directly', async () => {
  const { ready, reviewId } = await startedReview();
  jobs.delete(reviewId);
  const review = await cancelReview(ready.space.id, reviewId);
  expect(review.status).toBe('cancelled');
  expect((await periodById(ready.plan)).analysisReserved).toBe(0);
});

test('UTCID04: a completed review cannot be cancelled', async () => {
  const ready = await readyContract();
  const done = await storedReview(ready, { status: 'completed' });
  await expectError(cancelReview(ready.space.id, done.id), FINISHED, 409);
});

test('UTCID05: a failed review cannot be cancelled', async () => {
  const ready = await readyContract();
  const failed = await storedReview(ready, { status: 'failed' });
  await expectError(cancelReview(ready.space.id, failed.id), FINISHED, 409);
});

test('UTCID06: a review of another account is not found', async () => {
  const { reviewId } = await startedReview();
  const stranger = await personal();
  await expectError(cancelReview(stranger.id, reviewId), 'Không tìm thấy yêu cầu rà soát.', 404);
  expect((await ReviewModel.findById(reviewId)).status).toBe('queued');
});
