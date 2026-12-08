// Unit test cases for EXP-01 requestVerification (UTCID01–UTCID13 in the test-case sheet).
const {
  start, stop, reviewed, request, requested, claimed, expert, personal, expectError, runningReview, completedReview, addVersion,
  requestVerification, returnVerification, approveVerification, confirmAll, sessionOf, UserModel, ReviewModel, ExpertWorkRecordModel,
  business,
} = require('./helpers/experts');
const { PlanModel, SubscriptionPeriodModel } = require('../dist/models/subscription.model');
const { BUSINESS_TRIAL_PLAN } = require('../dist/services/billing/subscription.service');

beforeAll(start);
afterAll(stop);

test('UTCID01: a completed review is sent to verification with the consent and the note', async () => {
  const ctx = await reviewed();
  await expert();
  const created = await request(ctx, 'Nhờ kiểm tra điều khoản chấm dứt.');
  expect(created).toMatchObject({ status: 'requested', attempt: 1, requestNote: 'Nhờ kiểm tra điều khoản chấm dứt.', shareOriginalFile: false });
  expect(String(created.requestedBy)).toBe(ctx.requester.id);
  expect(String(created.consentedBy)).toBe(ctx.requester.id);
  expect(created.consentedAt).toBeInstanceOf(Date);
  expect(created.expertId).toBeUndefined();
});

test('UTCID02: the requester can share the original file when sending', async () => {
  const ctx = await reviewed();
  await expert();
  expect((await request(ctx, undefined, true)).shareOriginalFile).toBe(true);
});

test('UTCID03: a returned request is sent again as attempt 2 and the previous work is archived', async () => {
  const ctx = await claimed();
  await returnVerification(ctx.expert.id, ctx.review, 'Cần bổ sung phụ lục lương.');
  const again = await request(ctx, 'Đã bổ sung phụ lục.');
  expect(again).toMatchObject({ status: 'requested', attempt: 2, requestNote: 'Đã bổ sung phụ lục.' });
  expect(again.expertId).toBeUndefined();
  expect(again.decisionNote).toBeUndefined();
  expect(await ExpertWorkRecordModel.find({ reviewId: ctx.reviewId }).lean()).toEqual([
    expect.objectContaining({ attempt: 1, status: 'returned' }),
  ]);
});

test('UTCID04: a review already sent or already approved cannot be sent again', async () => {
  const waiting = await requested();
  await expectError(request(waiting), 'Kết quả rà soát này đã được gửi xác minh.', 409);
  const done = await claimed();
  await confirmAll(done);
  await approveVerification(done.expert.id, done.review);
  await expectError(request(done), 'Kết quả rà soát này đã được chuyên gia duyệt.', 409);
});

test('UTCID05: a review that is not completed in full cannot be verified', async () => {
  const NOT_FULL = 'Chỉ có thể xác minh lượt rà soát đã hoàn tất đầy đủ.';
  const ctx = await reviewed();
  await ReviewModel.updateOne({ _id: ctx.reviewId }, { $set: { 'result.partial': true } });
  await expectError(request(ctx), NOT_FULL, 409);
  await ReviewModel.updateOne({ _id: ctx.reviewId }, { $set: { status: 'failed' }, $unset: { result: '' } });
  await expectError(request(ctx), NOT_FULL, 409);
});

test('UTCID06: only the latest review of the latest version can be verified', async () => {
  const OUTDATED = 'Chỉ có thể xác minh kết quả rà soát mới nhất của hợp đồng.';
  const ctx = await reviewed();
  await completedReview(ctx.space, ctx.contract, ctx.version);
  await expectError(request(ctx), OUTDATED, 409);
  const other = await reviewed();
  await addVersion(other.contract);
  await expectError(request(other), OUTDATED, 409);
});

test('UTCID07: a contract being reviewed again cannot be sent', async () => {
  const ctx = await reviewed();
  await runningReview(ctx.space, ctx.contract, ctx.version);
  await expectError(request(ctx), 'Hợp đồng đang được rà soát lại. Vui lòng chờ hoàn tất.', 409);
});

test('UTCID08: without an active expert the request is rejected', async () => {
  const ctx = await reviewed();
  const active = await UserModel.find({ platformRole: 'expert', isActive: true }).select('_id').lean();
  await UserModel.updateMany({ _id: { $in: active.map((user) => user._id) } }, { $set: { isActive: false } });
  try {
    await expectError(request(ctx), 'Hiện chưa có chuyên gia LawScan nhận xác minh. Vui lòng thử lại sau.', 409);
  } finally {
    await UserModel.updateMany({ _id: { $in: active.map((user) => user._id) } }, { $set: { isActive: true } });
  }
  expect(await sessionOf(ctx)).toBeNull();
});

test('UTCID09: a review of another account is not found', async () => {
  const ctx = await reviewed();
  const stranger = await personal();
  await expectError(requestVerification(stranger.id, stranger.owner.id, ctx.review), 'Không tìm thấy yêu cầu rà soát.', 404);
});

test('UTCID10: two requests at the same time create only one verification', async () => {
  const ctx = await reviewed();
  await expert();
  const results = await Promise.allSettled([request(ctx), request(ctx)]);
  expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  expect(results.find((result) => result.status === 'rejected').reason).toMatchObject({ message: 'Kết quả rà soát này đã được gửi xác minh.', statusCode: 409 });
});

const NOT_INCLUDED = 'Gói hiện tại chưa có chuyên gia hỗ trợ xác minh. Vui lòng nâng cấp gói để gửi yêu cầu.';

test('UTCID11: a personal account on the free plan cannot send a review to an expert', async () => {
  await expert();
  const ctx = await reviewed({ plan: null });
  await expectError(request(ctx), NOT_INCLUDED, 403);
});

test('UTCID12: an organization needs its trial or a paid plan to send a review to an expert', async () => {
  await expert();
  const unpaid = await reviewed({ space: await business(), plan: null });
  await expectError(request(unpaid), NOT_INCLUDED, 403);
  const trial = await reviewed({ space: await business(), plan: null });
  await SubscriptionPeriodModel.create({
    orgId: trial.space.id, key: `trial-case:${trial.space.id}`, plan: BUSINESS_TRIAL_PLAN,
    startsAt: new Date(Date.now() - 60_000), endsAt: new Date(Date.now() + 7 * 24 * 60 * 60_000),
  });
  expect((await request(trial)).status).toBe('requested');
});

test('UTCID13: a paid period keeps expert support even if the plan drops it later; a new period follows the plan', async () => {
  await expert();
  const bought = await reviewed();
  await PlanModel.updateOne({ code: 'personal_pro' }, { $set: { expertSupport: false } });
  try {
    expect((await request(bought)).status).toBe('requested');
    const later = await reviewed();
    await expectError(request(later), NOT_INCLUDED, 403);
  } finally {
    await PlanModel.updateOne({ code: 'personal_pro' }, { $set: { expertSupport: true } });
  }
});
