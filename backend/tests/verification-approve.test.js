// Unit test cases for EXP-08 approveVerification (UTCID01–UTCID07 in the test-case sheet).
const {
  start, stop, requested, claimed, expert, expectError, decideFinding, approveVerification, confirmAll,
  ContractVersionModel, ExpertWorkRecordModel,
} = require('./helpers/experts');

beforeAll(start);
afterAll(stop);
const approve = (ctx, note, expertId = ctx.expert.id) => approveVerification(expertId, ctx.review, note);

test('UTCID01: when every finding is decided the verification is approved with the note and archived', async () => {
  const ctx = await claimed();
  await confirmAll(ctx);
  const approved = await approve(ctx, 'Kết quả AI chính xác.');
  expect(approved).toMatchObject({ status: 'approved', decisionNote: 'Kết quả AI chính xác.' });
  expect(approved.completedAt).toBeInstanceOf(Date);
  expect(await ExpertWorkRecordModel.findOne({ reviewId: ctx.reviewId }).lean()).toMatchObject({ attempt: 1, status: 'approved', title: 'Hợp đồng lao động' });
});

test('UTCID02: the issue counts of the version leave out rejected findings', async () => {
  const ctx = await claimed();
  await decideFinding(ctx.expert.id, ctx.review, ctx.findings[0].id, { verdict: 'confirmed' });
  await decideFinding(ctx.expert.id, ctx.review, ctx.findings[1].id, { verdict: 'rejected', reason: 'Không phải rủi ro.' });
  await approve(ctx);
  expect((await ContractVersionModel.findById(ctx.version._id).lean()).issueCounts).toMatchObject({ unclear: 1, total: 1 });
});

test('UTCID03: findings not yet decided block the approval', async () => {
  const ctx = await claimed({ findings: 3 });
  await decideFinding(ctx.expert.id, ctx.review, ctx.findings[0].id, { verdict: 'confirmed' });
  await expectError(approve(ctx), 'Còn 2 rủi ro chưa được xử lý.', 400);
});

test('UTCID04: a review with no finding can be approved with zero issues', async () => {
  const ctx = await claimed({ findings: 0 });
  await approve(ctx);
  expect((await ContractVersionModel.findById(ctx.version._id).lean()).issueCounts).toMatchObject({ total: 0 });
});

test('UTCID05: a request that is not claimed yet cannot be approved', async () => {
  const ctx = await requested();
  await expectError(approve(ctx), 'Hãy nhận yêu cầu xác minh trước khi thao tác.', 409);
});

test('UTCID06: another expert cannot approve', async () => {
  const ctx = await claimed();
  await confirmAll(ctx);
  await expectError(approve(ctx, undefined, (await expert()).id), 'Một chuyên gia khác đang xác minh kết quả này.', 403);
});

test('UTCID07: an approved verification cannot be approved again', async () => {
  const ctx = await claimed();
  await confirmAll(ctx);
  await approve(ctx);
  await expectError(approve(ctx), 'Hãy nhận yêu cầu xác minh trước khi thao tác.', 409);
});
