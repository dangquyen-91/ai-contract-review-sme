// Unit test cases for EXP-06 addFinding (UTCID01–UTCID06 in the test-case sheet).
const {
  start, stop, requested, claimed, expert, expectError, addFinding, actionsOf,
} = require('./helpers/experts');

beforeAll(start);
afterAll(stop);
const INPUT = {
  checkGroup: 'compliance', title: 'Chấm dứt không báo trước trái luật', problem: ['Công ty chấm dứt bất cứ lúc nào.'],
  consequences: ['Người lao động mất việc đột ngột.'], recommendations: ['Bổ sung thời hạn báo trước 30 ngày.'], reason: 'AI chưa phát hiện.',
};
const add = (ctx, fields = {}, expertId = ctx.expert.id) => addFinding(expertId, ctx.review, { ...INPUT, ...fields });

test('UTCID01: a finding added on a clause is a clause risk with the group label and an add action', async () => {
  const ctx = await claimed();
  const finding = await add(ctx, { clauseIndex: 3 });
  expect(finding).toMatchObject({
    findingType: 'clause_risk', checkGroup: 'compliance', label: 'Vi phạm', outcome: 'failed', detectedBy: 'expert',
    title: 'Chấm dứt không báo trước trái luật', verification: { verdict: 'added', reason: 'AI chưa phát hiện.' },
  });
  expect(String(finding.clauseId)).toBe(ctx.clauses[3].id);
  const [action] = await actionsOf(finding);
  expect(action).toMatchObject({ action: 'add', reason: 'AI chưa phát hiện.', after: { clauseIndex: 3, checkGroup: 'compliance' } });
  expect(action.before).toBeUndefined();
});

test('UTCID02: a finding without a clause is about missing content in the whole contract', async () => {
  const ctx = await claimed();
  const finding = await add(ctx, { checkGroup: 'completeness', title: 'Thiếu điều khoản bảo hiểm' });
  expect(finding).toMatchObject({ findingType: 'missing_clause', clauseId: null, label: 'Thiếu nội dung' });
});

test('UTCID03: the first clause (index 0) can be chosen', async () => {
  const ctx = await claimed();
  expect(String((await add(ctx, { clauseIndex: 0 })).clauseId)).toBe(ctx.clauses[0].id);
});

test('UTCID04: a clause that is not in the contract is rejected', async () => {
  const ctx = await claimed();
  await expectError(add(ctx, { clauseIndex: 4 }), 'Không tìm thấy điều khoản đã chọn trong hợp đồng.', 400);
});

test('UTCID05: a request that is not claimed yet cannot get findings', async () => {
  const ctx = await requested();
  await expectError(add(ctx), 'Hãy nhận yêu cầu xác minh trước khi thao tác.', 409);
});

test('UTCID06: another expert cannot add findings', async () => {
  const ctx = await claimed();
  await expectError(add(ctx, {}, (await expert()).id), 'Một chuyên gia khác đang xác minh kết quả này.', 403);
});
