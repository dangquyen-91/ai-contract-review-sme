// Unit test cases for EXP-05 decideFinding (UTCID01–UTCID11 in the test-case sheet).
const {
  start, stop, reviewed, requested, claimed, expert, expectError, addAiFinding, mongoose,
  decideFinding, addFinding, RiskFindingModel, actionsOf,
} = require('./helpers/experts');

beforeAll(start);
afterAll(stop);
const decide = (ctx, finding, input, expertId = ctx.expert.id) => decideFinding(expertId, ctx.review, finding.id ?? finding, input);

test('UTCID01: confirming a finding records the verdict, the original group and a confirm action', async () => {
  const ctx = await claimed();
  const finding = await decide(ctx, ctx.findings[0], { verdict: 'confirmed' });
  expect(finding.verification).toMatchObject({ verdict: 'confirmed', originalGroup: 'clarity' });
  expect(String(finding.verification.verifiedBy)).toBe(ctx.expert.id);
  const [action] = await actionsOf(finding);
  expect(action).toMatchObject({ action: 'confirm', attempt: 1, before: { title: 'Phát hiện số 1', clauseIndex: 2 }, after: { title: 'Phát hiện số 1' } });
});

test('UTCID02: rejecting a finding keeps the reason', async () => {
  const ctx = await claimed();
  const finding = await decide(ctx, ctx.findings[0], { verdict: 'rejected', reason: 'Điều 2 đã ghi rõ ngày trả lương.' });
  expect(finding.verification).toMatchObject({ verdict: 'rejected', reason: 'Điều 2 đã ghi rõ ngày trả lương.' });
  expect((await actionsOf(finding))[0]).toMatchObject({ action: 'reject', reason: 'Điều 2 đã ghi rõ ngày trả lương.' });
});

test('UTCID03: adjusting the group and the title updates the label and records before and after', async () => {
  const ctx = await claimed();
  const finding = await decide(ctx, ctx.findings[0], { verdict: 'adjusted', checkGroup: 'compliance', title: 'Trả lương trễ hơn luật cho phép' });
  expect(finding).toMatchObject({ checkGroup: 'compliance', label: 'Vi phạm', outcome: 'failed', title: 'Trả lương trễ hơn luật cho phép' });
  expect(finding.verification).toMatchObject({ verdict: 'adjusted', originalGroup: 'clarity' });
  expect((await actionsOf(finding))[0]).toMatchObject({
    action: 'adjust', before: { checkGroup: 'clarity', label: 'Chưa rõ ràng' }, after: { checkGroup: 'compliance', label: 'Vi phạm' },
  });
});

test('UTCID04: an adjustment that changes nothing is rejected', async () => {
  const ctx = await claimed();
  await expectError(decide(ctx, ctx.findings[0], { verdict: 'adjusted', title: 'Phát hiện số 1', checkGroup: 'clarity' }), 'Nội dung điều chỉnh giống với hiện tại.', 400);
  expect((await RiskFindingModel.findById(ctx.findings[0]._id).lean()).verification).toBeUndefined();
});

test('UTCID05: giving a referral an issue group turns it into a clause risk', async () => {
  const ctx = await claimed({ findings: 0 });
  const referral = await addAiFinding(ctx, { clauseIndex: 3, findingType: 'referral', outcome: 'referral', checkGroup: 'referral', label: 'Cần chuyên gia', title: 'Điều khoản cạnh tranh' });
  const finding = await decide(ctx, referral, { verdict: 'adjusted', checkGroup: 'balance' });
  expect(finding).toMatchObject({ findingType: 'clause_risk', checkGroup: 'balance', label: 'Nên thương lượng', outcome: 'failed' });
  expect(finding.verification.originalGroup).toBe('referral');
});

test('UTCID06: adjusting twice keeps the group the AI first gave', async () => {
  const ctx = await claimed();
  await decide(ctx, ctx.findings[0], { verdict: 'adjusted', checkGroup: 'compliance' });
  const finding = await decide(ctx, ctx.findings[0], { verdict: 'adjusted', checkGroup: 'balance' });
  expect(finding.verification).toMatchObject({ verdict: 'adjusted', originalGroup: 'clarity' });
});

test('UTCID07: a finding the expert added can be adjusted but not confirmed or rejected', async () => {
  const ctx = await claimed();
  const added = await addFinding(ctx.expert.id, ctx.review, { checkGroup: 'completeness', title: 'Thiếu bảo hiểm xã hội', problem: ['Không nêu bảo hiểm.'], consequences: [], recommendations: [] });
  await expectError(decide(ctx, added, { verdict: 'confirmed' }), 'Rủi ro do chuyên gia thêm chỉ có thể chỉnh sửa hoặc xóa.', 400);
  const adjusted = await decide(ctx, added, { verdict: 'adjusted', title: 'Thiếu điều khoản bảo hiểm xã hội' });
  expect(adjusted.verification.verdict).toBe('added');
  expect(adjusted.verification.originalGroup).toBeUndefined();
});

test('UTCID08: a finding of another review is not found', async () => {
  const ctx = await claimed();
  const other = await reviewed();
  await expectError(decide(ctx, other.findings[0], { verdict: 'confirmed' }), 'Không tìm thấy rủi ro trong kết quả rà soát này.', 404);
  await expectError(decide(ctx, new mongoose.Types.ObjectId().toString(), { verdict: 'confirmed' }), 'Không tìm thấy rủi ro trong kết quả rà soát này.', 404);
});

test('UTCID09: a request that is not claimed yet cannot be decided', async () => {
  const ctx = await requested();
  await expectError(decide(ctx, ctx.findings[0], { verdict: 'confirmed' }), 'Hãy nhận yêu cầu xác minh trước khi thao tác.', 409);
});

test('UTCID10: another expert cannot decide on a claimed request', async () => {
  const ctx = await claimed();
  await expectError(decide(ctx, ctx.findings[0], { verdict: 'confirmed' }, (await expert()).id), 'Một chuyên gia khác đang xác minh kết quả này.', 403);
});

test('UTCID11: a review never sent to verification cannot be decided', async () => {
  const ctx = await reviewed();
  await expectError(decideFinding((await expert()).id, ctx.review, ctx.findings[0].id, { verdict: 'confirmed' }), 'Kết quả rà soát này chưa được gửi xác minh.', 404);
});
