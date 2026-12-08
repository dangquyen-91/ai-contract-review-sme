// Unit test cases for EXP-02 getVerification (UTCID01–UTCID07 in the test-case sheet).
const {
  start, stop, reviewed, requested, claimed, personal, expectError, mongoose,
  getVerification, decideFinding, approveVerification, confirmAll, call,
} = require('./helpers/experts');

beforeAll(start);
afterAll(stop);
const get = (ctx) => getVerification(ctx.space.id, ctx.review);

test('UTCID01: a review never sent to verification has no verification and no actions', async () => {
  const ctx = await reviewed();
  expect(await get(ctx)).toEqual({ verification: null, actions: [] });
});

test('UTCID02: a waiting request shows the requester and no expert yet', async () => {
  const ctx = await requested();
  const { verification, actions } = await get(ctx);
  expect(verification).toMatchObject({ status: 'requested', attempt: 1, requestedBy: { name: ctx.requester.name } });
  expect(verification.expertId).toBeUndefined();
  expect(actions).toEqual([]);
});

test('UTCID03: the expert actions are listed oldest first with the expert name', async () => {
  const ctx = await claimed();
  await decideFinding(ctx.expert.id, ctx.review, ctx.findings[0].id, { verdict: 'confirmed' });
  await decideFinding(ctx.expert.id, ctx.review, ctx.findings[1].id, { verdict: 'rejected', reason: 'Hợp đồng đã ghi rõ ngày trả lương.' });
  const { verification, actions } = await get(ctx);
  expect(verification).toMatchObject({ status: 'in_progress', expertId: { name: ctx.expert.name } });
  expect(actions.map((action) => [action.action, action.reason, action.expertId.name])).toEqual([
    ['confirm', undefined, ctx.expert.name],
    ['reject', 'Hợp đồng đã ghi rõ ngày trả lương.', ctx.expert.name],
  ]);
});

test('UTCID04: an approved verification shows its status and the expert note', async () => {
  const ctx = await claimed();
  await confirmAll(ctx);
  await approveVerification(ctx.expert.id, ctx.review, 'Kết quả AI chính xác.');
  expect((await get(ctx)).verification).toMatchObject({ status: 'approved', decisionNote: 'Kết quả AI chính xác.' });
});

test('UTCID05: a review of another account is not found', async () => {
  const ctx = await requested();
  const stranger = await personal();
  await expectError(getVerification(stranger.id, ctx.review), 'Không tìm thấy yêu cầu rà soát.', 404);
});

test('UTCID06: an unknown review is not found', async () => {
  const ctx = await reviewed();
  await expectError(getVerification(ctx.space.id, new mongoose.Types.ObjectId().toString()), 'Không tìm thấy yêu cầu rà soát.', 404);
});

test('UTCID07: the status page is told whether the plan includes expert support', async () => {
  const free = await reviewed({ plan: null });
  const freeStatus = await call('get', `/reviews/${free.review}/verification`, free.requester);
  expect(freeStatus.status).toBe(200);
  expect(freeStatus.body.data).toMatchObject({ verification: null, actions: [], expertSupport: false });
  const pro = await reviewed();
  expect((await call('get', `/reviews/${pro.review}/verification`, pro.requester)).body.data.expertSupport).toBe(true);
});
