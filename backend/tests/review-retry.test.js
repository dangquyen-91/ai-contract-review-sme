// Unit test cases for REV-06 retryReview (UTCID01–UTCID10 in the test-case sheet).
const {
  start, stop, readyContract, storedReview, setJob, jobOf, periodById, personal, addVersion, expectError, ContractModel,
} = require('./helpers/reviews');
const { retryReview } = require('../dist/services/review/review.service');

beforeAll(start);
afterAll(stop);
const RUNNING = 'Hợp đồng đang được rà soát. Vui lòng chờ yêu cầu hiện tại hoàn tất.';
const NOT_RETRYABLE = 'Chỉ có thể thử lại yêu cầu rà soát đã thất bại hoặc bị hủy.';

const retryInput = (ready, review, fields = {}) => ({
  orgId: ready.space.id,
  userId: ready.space.owner.id,
  reviewId: String(review._id),
  idempotencyKey: `retry-${Math.random().toString(36).slice(2)}`,
  isPersonal: true,
  ...fields,
});
async function failedReview(fields = {}) {
  const ready = await readyContract();
  const review = await storedReview(ready, {
    status: 'failed',
    error: 'AI quá tải',
    errorCode: 'AI_OVERLOADED',
    finishedAt: new Date(),
    stages: { segmentation: 'completed', summary: 'failed', riskDetection: 'pending' },
    ...fields,
  });
  return { ready, review };
}

test('UTCID01: a failed review is queued again, keeps finished stages and reserves new units', async () => {
  const { ready, review } = await failedReview();
  const retried = await retryReview(retryInput(ready, review));
  expect(retried).toMatchObject({
    status: 'queued',
    stages: { segmentation: 'completed', summary: 'pending', riskDetection: 'pending' },
  });
  expect(retried.error).toBeUndefined();
  expect(retried.errorCode).toBeUndefined();
  expect(retried.finishedAt).toBeUndefined();
  expect(jobOf(review._id).state).toBe('waiting');
  expect((await periodById(ready.plan)).analysisReserved).toBe(2);
});

test('UTCID02: a cancelled review can be retried', async () => {
  const { ready, review } = await failedReview({ status: 'cancelled', errorCode: 'CANCELLED' });
  expect((await retryReview(retryInput(ready, review))).status).toBe('queued');
});

test('UTCID03: a completed review cannot be retried', async () => {
  const { ready, review } = await failedReview({ status: 'completed' });
  await expectError(retryReview(retryInput(ready, review)), NOT_RETRYABLE, 409);
});

test('UTCID04: a review of another account is not found', async () => {
  const { review } = await failedReview();
  const stranger = await personal();
  await expectError(
    retryReview({ ...retryInput({ space: stranger }, review) }),
    'Không tìm thấy yêu cầu rà soát.',
    404,
  );
});

test('UTCID05: a contract whose type was not confirmed cannot be retried', async () => {
  const { ready, review } = await failedReview();
  await ContractModel.updateOne({ _id: ready.contract._id }, { $unset: { type: '' } });
  await expectError(
    retryReview(retryInput(ready, review)),
    'Vui lòng xác nhận loại hợp đồng trước khi bắt đầu rà soát.',
    409,
  );
});

test('UTCID06: a personal account cannot retry a labor contract reviewed as the employer', async () => {
  const { ready, review } = await failedReview();
  await ContractModel.updateOne({ _id: ready.contract._id }, { $set: { ourParty: 'employer' } });
  await expectError(
    retryReview(retryInput(ready, review)),
    'Tài khoản cá nhân chỉ rà soát hợp đồng lao động ở vai trò người lao động.',
    400,
  );
});

test('UTCID07: a review of an older version cannot be retried', async () => {
  const { ready, review } = await failedReview();
  await addVersion(ready.contract);
  await expectError(
    retryReview(retryInput(ready, review)),
    'Hợp đồng đã có phiên bản mới. Vui lòng bắt đầu lượt rà soát mới.',
    409,
  );
});

test('UTCID08: a quote made for another version is rejected', async () => {
  const { ready, review } = await failedReview();
  await expectError(
    retryReview(retryInput(ready, review, { billing: { versionId: String(ready.contract._id), units: 2 } })),
    'Phiên bản hợp đồng đã thay đổi. Vui lòng kiểm tra lại số trang.',
    409,
  );
});

test('UTCID09: a contract with another review running cannot be retried', async () => {
  const { ready, review } = await failedReview();
  const running = await storedReview(ready, { status: 'running', activeLock: true });
  setJob(running._id, 'active');
  await expectError(retryReview(retryInput(ready, review)), RUNNING, 409);
  expect((await periodById(ready.plan)).analysisReserved).toBe(0);
});

test('UTCID10: a review whose previous job is still ending must wait', async () => {
  const { ready, review } = await failedReview();
  setJob(review._id, 'active');
  await expectError(
    retryReview(retryInput(ready, review)),
    'Yêu cầu trước vẫn đang kết thúc. Vui lòng thử lại sau ít phút.',
    409,
  );
  expect((await periodById(ready.plan)).analysisReserved).toBe(0);
});
