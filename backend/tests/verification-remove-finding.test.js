// Unit test cases for EXP-07 removeFinding (UTCID01–UTCID05 in the test-case sheet).
const {
  start, stop, claimed, expert, expectError, mongoose, addFinding, removeFinding, approveVerification, confirmAll,
  RiskFindingModel, actionsOf,
} = require('./helpers/experts');

beforeAll(start);
afterAll(stop);
const added = (ctx) => addFinding(ctx.expert.id, ctx.review, {
  checkGroup: 'completeness', title: 'Thiếu bảo hiểm', problem: ['Không nêu bảo hiểm xã hội.'], consequences: [], recommendations: [],
});

test('UTCID01: a finding the expert added is deleted with its citations and a remove action is recorded', async () => {
  const ctx = await claimed();
  const finding = await added(ctx);
  await RiskFindingModel.updateOne({ _id: finding._id }, { $set: { citations: [{ legalKnowledgeChunkId: new mongoose.Types.ObjectId(), relevanceScore: 0.8 }] } });
  await removeFinding(ctx.expert.id, ctx.review, finding.id);
  expect(await RiskFindingModel.exists({ _id: finding._id })).toBeNull();
  expect((await actionsOf(finding)).map((action) => action.action)).toEqual(['add', 'remove']);
});

test('UTCID02: a finding found by the AI cannot be deleted', async () => {
  const ctx = await claimed();
  await expectError(removeFinding(ctx.expert.id, ctx.review, ctx.findings[0].id), 'Chỉ có thể xóa rủi ro do chuyên gia thêm. Hãy bác bỏ rủi ro do AI phát hiện.', 400);
  expect(await RiskFindingModel.exists({ _id: ctx.findings[0]._id })).not.toBeNull();
});

test('UTCID03: an unknown finding is not found', async () => {
  const ctx = await claimed();
  await expectError(removeFinding(ctx.expert.id, ctx.review, new mongoose.Types.ObjectId().toString()), 'Không tìm thấy rủi ro trong kết quả rà soát này.', 404);
});

test('UTCID04: another expert cannot delete findings', async () => {
  const ctx = await claimed();
  const finding = await added(ctx);
  await expectError(removeFinding((await expert()).id, ctx.review, finding.id), 'Một chuyên gia khác đang xác minh kết quả này.', 403);
});

test('UTCID05: after approval no finding can be deleted', async () => {
  const ctx = await claimed();
  const finding = await added(ctx);
  await confirmAll(ctx);
  await approveVerification(ctx.expert.id, ctx.review);
  await expectError(removeFinding(ctx.expert.id, ctx.review, finding.id), 'Hãy nhận yêu cầu xác minh trước khi thao tác.', 409);
});
