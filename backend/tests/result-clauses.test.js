// Unit test cases for RES-01 listClauses (UTCID01–UTCID06 in the test-case sheet).
const {
  start, stop, segmentedContract, completeReview, personal, addVersion, missingId, expectError, ReviewModel,
} = require('./helpers/segmented');
const { listClauses } = require('../dist/services/analysis/clause.service');

beforeAll(start);
afterAll(stop);
const list = (ctx, ...rest) => listClauses(ctx.space.id, ctx.contract.id, ...rest);

test('UTCID01: the clauses of the latest completed review are listed in contract order with their type', async () => {
  const ctx = await segmentedContract();
  await completeReview(ctx);
  const clauses = await list(ctx);
  expect(clauses.map((clause) => clause.index)).toEqual([0, 1, 2, 3]);
  expect(clauses[2].text).toBe(ctx.clauses[2].text);
  expect(clauses[2].clauseTypeId.code).toBe('wages');
});

test('UTCID02: a version that has no completed review yet has no clauses', async () => {
  const ctx = await segmentedContract();
  await completeReview(ctx, { status: 'running', finishedAt: undefined });
  expect(await list(ctx)).toEqual([]);
});

test('UTCID03: the clauses of a chosen earlier review are listed', async () => {
  const ctx = await segmentedContract();
  await completeReview(ctx, { status: 'failed' });
  const clauses = await list(ctx, undefined, String(ctx.reviewId));
  expect(clauses).toHaveLength(4);
});

test('UTCID04: an older version is answered from its own review, not the newest version', async () => {
  const ctx = await segmentedContract();
  await completeReview(ctx);
  await addVersion(ctx.contract);
  expect(await list(ctx)).toEqual([]);
  expect(await list(ctx, String(ctx.version._id))).toHaveLength(4);
});

test('UTCID05: a contract of another account is not found', async () => {
  const ctx = await segmentedContract();
  const stranger = await personal();
  await expectError(listClauses(stranger.id, ctx.contract.id), 'Không tìm thấy hợp đồng.', 404);
});

test('UTCID06: a review or version that does not belong to the contract is not found', async () => {
  const ctx = await segmentedContract();
  await expectError(list(ctx, undefined, missingId()), 'Không tìm thấy lượt rà soát.', 404);
  await expectError(list(ctx, missingId()), 'Không tìm thấy phiên bản hợp đồng.', 404);
  expect(await ReviewModel.countDocuments({ contractId: ctx.contract._id })).toBe(0);
});
