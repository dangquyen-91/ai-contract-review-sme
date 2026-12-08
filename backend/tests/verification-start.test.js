// Unit test cases for EXP-04 startVerification (UTCID01–UTCID06 in the test-case sheet).
const {
  start, stop, reviewed, requested, claimed, expert, expectError,
  startVerification, approveVerification, returnVerification, confirmAll,
} = require('./helpers/experts');

beforeAll(start);
afterAll(stop);

test('UTCID01: an expert claims a waiting request', async () => {
  const ctx = await requested();
  const session = await startVerification(ctx.expert.id, ctx.review);
  expect(session).toMatchObject({ status: 'in_progress' });
  expect(String(session.expertId)).toBe(ctx.expert.id);
  expect(session.assignedAt).toBeInstanceOf(Date);
});

test('UTCID02: claiming again by the same expert returns the same request', async () => {
  const ctx = await claimed();
  const first = await startVerification(ctx.expert.id, ctx.review);
  const again = await startVerification(ctx.expert.id, ctx.review);
  expect(again.id).toBe(first.id);
  expect(again.assignedAt).toEqual(first.assignedAt);
});

test('UTCID03: a request claimed by another expert cannot be claimed', async () => {
  const ctx = await claimed();
  await expectError(startVerification((await expert()).id, ctx.review), 'Một chuyên gia khác đang xác minh kết quả này.', 409);
});

test('UTCID04: an approved or returned request cannot be claimed', async () => {
  const ENDED = 'Yêu cầu xác minh đã kết thúc.';
  const approved = await claimed();
  await confirmAll(approved);
  await approveVerification(approved.expert.id, approved.review);
  await expectError(startVerification(approved.expert.id, approved.review), ENDED, 409);
  const returned = await claimed();
  await returnVerification(returned.expert.id, returned.review, 'Thiếu phụ lục.');
  await expectError(startVerification((await expert()).id, returned.review), ENDED, 409);
});

test('UTCID05: a review that was never sent cannot be claimed', async () => {
  const ctx = await reviewed();
  await expectError(startVerification((await expert()).id, ctx.review), 'Kết quả rà soát này chưa được gửi xác minh.', 404);
});

test('UTCID06: when two experts claim at the same time only one gets the request', async () => {
  const ctx = await requested();
  const other = await expert();
  const results = await Promise.allSettled([startVerification(ctx.expert.id, ctx.review), startVerification(other.id, ctx.review)]);
  expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  expect(results.find((result) => result.status === 'rejected').reason).toMatchObject({ message: 'Một chuyên gia khác đang xác minh kết quả này.', statusCode: 409 });
});
