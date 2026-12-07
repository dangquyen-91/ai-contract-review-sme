// Unit test cases for EXP-09 returnVerification (UTCID01–UTCID05 in the test-case sheet).
const {
  start, stop, reviewed, requested, claimed, expert, expectError, decideFinding, returnVerification, ExpertWorkRecordModel,
} = require('./helpers/experts');

beforeAll(start);
afterAll(stop);
const REASON = 'Cần bổ sung phụ lục thang lương.';

test('UTCID01: the verification is returned with the reason and the work is archived', async () => {
  const ctx = await claimed();
  await decideFinding(ctx.expert.id, ctx.review, ctx.findings[0].id, { verdict: 'confirmed' });
  const returned = await returnVerification(ctx.expert.id, ctx.review, REASON);
  expect(returned).toMatchObject({ status: 'returned', decisionNote: REASON });
  expect(returned.completedAt).toBeInstanceOf(Date);
  const record = await ExpertWorkRecordModel.findOne({ reviewId: ctx.reviewId }).select('+workspaceJson +decisionNote');
  expect(record.toObject()).toMatchObject({ attempt: 1, status: 'returned', decisionNote: REASON });
  expect(JSON.parse(record.workspaceJson)).toMatchObject({ historical: true, verification: { status: 'returned', decisionNote: REASON } });
});

test('UTCID02: a request can be returned before every finding is decided', async () => {
  const ctx = await claimed({ findings: 3 });
  await expect(returnVerification(ctx.expert.id, ctx.review, REASON)).resolves.toMatchObject({ status: 'returned' });
});

test('UTCID03: a request that is not claimed yet cannot be returned', async () => {
  const ctx = await requested();
  await expectError(returnVerification(ctx.expert.id, ctx.review, REASON), 'Hãy nhận yêu cầu xác minh trước khi thao tác.', 409);
});

test('UTCID04: another expert cannot return the request', async () => {
  const ctx = await claimed();
  await expectError(returnVerification((await expert()).id, ctx.review, REASON), 'Một chuyên gia khác đang xác minh kết quả này.', 403);
});

test('UTCID05: a review never sent to verification cannot be returned', async () => {
  const ctx = await reviewed();
  await expectError(returnVerification((await expert()).id, ctx.review, REASON), 'Kết quả rà soát này chưa được gửi xác minh.', 404);
});
