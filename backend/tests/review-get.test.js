// Unit test cases for REV-03 getReview (UTCID01–UTCID04 in the test-case sheet).
const { start, stop, readyContract, storedReview, personal, missingId, expectError } = require('./helpers/reviews');
const { getReview } = require('../dist/services/review/review.service');

beforeAll(start);
afterAll(stop);

test('UTCID01: a running review is returned with its stages', async () => {
  const ready = await readyContract();
  const stored = await storedReview(ready, {
    status: 'running',
    activeLock: true,
    currentStage: 'summary',
    stages: { segmentation: 'completed', summary: 'running', riskDetection: 'pending' },
  });
  const review = await getReview(ready.space.id, stored.id);
  expect(review).toMatchObject({
    status: 'running',
    currentStage: 'summary',
    stages: { segmentation: 'completed', summary: 'running', riskDetection: 'pending' },
  });
  expect(review).not.toHaveProperty('activeLock');
  expect(review).not.toHaveProperty('usageRunId');
});

test('UTCID02: a completed review is returned with its result', async () => {
  const ready = await readyContract();
  const stored = await storedReview(ready, {
    status: 'completed',
    stages: { segmentation: 'completed', summary: 'completed', riskDetection: 'completed' },
    result: { clauseCount: 4, findings: [] },
  });
  const review = await getReview(ready.space.id, stored.id);
  expect(review.status).toBe('completed');
  expect(review.result).toMatchObject({ clauseCount: 4, findings: [] });
});

test('UTCID03: a review of another account is not found', async () => {
  const ready = await readyContract();
  const stored = await storedReview(ready, { status: 'completed' });
  const stranger = await personal();
  await expectError(getReview(stranger.id, stored.id), 'Không tìm thấy yêu cầu rà soát.', 404);
});

test('UTCID04: a review ID that does not exist is not found', async () => {
  const ready = await readyContract();
  await expectError(getReview(ready.space.id, missingId()), 'Không tìm thấy yêu cầu rà soát.', 404);
});
