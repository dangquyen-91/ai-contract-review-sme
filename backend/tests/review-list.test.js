// Unit test cases for REV-02 listReviews (UTCID01–UTCID04 in the test-case sheet).
const { start, stop, readyContract, storedReview, personal, expectError } = require('./helpers/reviews');
const { listReviews } = require('../dist/services/review/review.service');

beforeAll(start);
afterAll(stop);

test('UTCID01: the reviews of a contract are listed newest first', async () => {
  const ready = await readyContract();
  const older = await storedReview(ready, { status: 'failed', createdAt: new Date(Date.now() - 60_000) });
  const newer = await storedReview(ready, { status: 'completed' });
  const reviews = await listReviews(ready.space.id, ready.contract.id);
  expect(reviews.map((review) => String(review._id))).toEqual([newer.id, older.id]);
  expect(reviews.map((review) => review.status)).toEqual(['completed', 'failed']);
});

test('UTCID02: a contract without reviews gives an empty list', async () => {
  const ready = await readyContract();
  expect(await listReviews(ready.space.id, ready.contract.id)).toEqual([]);
});

test('UTCID03: the contract of another account is not found', async () => {
  const ready = await readyContract();
  const stranger = await personal();
  await expectError(listReviews(stranger.id, ready.contract.id), 'Không tìm thấy hợp đồng.', 404);
});

test('UTCID04: internal locking and billing fields are not returned', async () => {
  const ready = await readyContract();
  await storedReview(ready, { status: 'running', activeLock: true });
  const [review] = await listReviews(ready.space.id, ready.contract.id);
  expect(review.status).toBe('running');
  expect(review).not.toHaveProperty('activeLock');
  expect(review).not.toHaveProperty('usageRunId');
});
