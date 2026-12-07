// Unit test cases for REV-01 startReview (UTCID01–UTCID12 in the test-case sheet).
const {
  start, stop, readyContract, reviewInput, storedReview, openVerification, setJob, jobOf, periodById,
  personal, addContract, expectError, ReviewModel, UsageRunModel, queue,
} = require('./helpers/reviews');
const { startReview } = require('../dist/services/review/review.service');

beforeAll(start);
afterAll(stop);
const RUNNING = 'Hợp đồng đang được rà soát. Vui lòng chờ yêu cầu hiện tại hoàn tất.';

test('UTCID01: a readable contract starts a queued review and reserves its units', async () => {
  const ready = await readyContract({ pages: 8 });
  const { review, replayed } = await startReview(reviewInput(ready, { analysisFocus: 'Điều khoản lương' }));
  expect(replayed).toBe(false);
  expect(review).toMatchObject({ status: 'queued', analysisFocus: 'Điều khoản lương' });
  expect(review).not.toHaveProperty('activeLock');
  expect(review).not.toHaveProperty('usageRunId');
  expect(jobOf(review._id)).toMatchObject({ state: 'waiting', data: { reviewId: String(review._id) } });
  expect((await periodById(ready.plan)).analysisReserved).toBe(2);
  expect((await ReviewModel.findById(review._id)).activeLock).toBe(true);
});

test('UTCID02: repeating the request with the same key returns the same review without a new charge', async () => {
  const ready = await readyContract();
  const input = reviewInput(ready);
  const first = await startReview(input);
  const again = await startReview(input);
  expect(again.replayed).toBe(true);
  expect(String(again.review._id)).toBe(String(first.review._id));
  expect(await UsageRunModel.countDocuments({ orgId: ready.space.id })).toBe(1);
  expect((await periodById(ready.plan)).analysisReserved).toBe(2);
});

test('UTCID03: a key already used for another contract is rejected', async () => {
  const ready = await readyContract();
  const { contract: other } = await addContract(ready.space);
  const input = reviewInput(ready);
  await startReview(input);
  await expectError(
    startReview({ ...input, contractId: other.id }),
    'Mã yêu cầu đã được dùng cho hợp đồng khác. Vui lòng tải lại và thử lại.',
    409,
  );
});

test('UTCID04: a contract of another account is not found', async () => {
  const ready = await readyContract();
  const stranger = await personal();
  await expectError(startReview(reviewInput(ready, { orgId: stranger.id })), 'Không tìm thấy hợp đồng.', 404);
});

test('UTCID05: a quote made for an older version is rejected', async () => {
  const ready = await readyContract();
  await expectError(
    startReview(reviewInput(ready, { billing: { versionId: String(ready.contract._id), units: 2 } })),
    'Phiên bản hợp đồng đã thay đổi. Vui lòng kiểm tra lại số trang.',
    409,
  );
  expect((await periodById(ready.plan)).analysisReserved).toBe(0);
});

test('UTCID06: a contract whose file is still being read is rejected', async () => {
  const ready = await readyContract({ contract: { version: { extractionStatus: 'pending' } } });
  await expectError(
    startReview(reviewInput(ready)),
    'Hợp đồng chưa có tệp để rà soát. Vui lòng tải tệp lên trước.',
    400,
  );
});

test('UTCID07: a contract whose text could not be read is rejected', async () => {
  const ready = await readyContract({ contract: { version: { extractionStatus: 'failed' } } });
  await expectError(startReview(reviewInput(ready)), 'Chưa đọc được nội dung hợp đồng. Vui lòng tải lại tệp.', 400);
});

test('UTCID08: a contract with a review still running is rejected', async () => {
  const ready = await readyContract();
  const running = await storedReview(ready, { status: 'running', activeLock: true });
  setJob(running._id, 'active');
  await expectError(startReview(reviewInput(ready)), RUNNING, 409);
  expect((await periodById(ready.plan)).analysisReserved).toBe(0);
});

test('UTCID09: a running review whose job was lost is closed as failed and a new review starts', async () => {
  const ready = await readyContract();
  const lost = await storedReview(ready, { status: 'running', activeLock: true });
  const { review } = await startReview(reviewInput(ready));
  expect(review.status).toBe('queued');
  const closed = await ReviewModel.findById(lost._id);
  expect(closed).toMatchObject({ status: 'failed', errorCode: 'UNKNOWN', error: 'Tác vụ rà soát đã bị gián đoạn. Vui lòng thử lại.' });
  expect(closed.activeLock).toBeUndefined();
});

test('UTCID10: a review that needs more units than the plan has left is rejected', async () => {
  const ready = await readyContract({ pages: 8, period: { analysisUsed: 29 } });
  await expectError(
    startReview(reviewInput(ready)),
    'Không đủ lượt rà soát AI. Cần 2 lượt, còn 1 lượt trong kỳ. Vui lòng mua thêm lượt, nâng cấp gói hoặc chờ kỳ tiếp theo.',
    403,
  );
  expect(await ReviewModel.countDocuments({ contractId: ready.contract._id })).toBe(0);
});

test('UTCID11: when the job cannot be queued the review is removed and its units are returned', async () => {
  const ready = await readyContract();
  queue.addJobWithTimeout.mockRejectedValueOnce(new Error('Redis is unavailable'));
  await expect(startReview(reviewInput(ready))).rejects.toThrow('Redis is unavailable');
  expect(await ReviewModel.countDocuments({ contractId: ready.contract._id })).toBe(0);
  expect((await periodById(ready.plan)).analysisReserved).toBe(0);
});

test('UTCID12: a contract whose results are being checked by an expert cannot be reviewed again', async () => {
  const ready = await readyContract();
  const done = await storedReview(ready, { status: 'completed' });
  await openVerification(ready, done);
  await expectError(
    startReview(reviewInput(ready)),
    'Kết quả rà soát đang được chuyên gia xác minh. Vui lòng chờ chuyên gia duyệt hoặc trả lại trước khi rà soát lại.',
    409,
  );
});
