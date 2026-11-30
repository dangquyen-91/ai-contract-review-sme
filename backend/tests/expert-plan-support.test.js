// Expert verification is a plan benefit: the free plan does not include it; Pro, business plans and the trial do.
const {
  start, stop, reviewed, request, expert, subscribe, business, expectError,
} = require('./helpers/experts');
const { PlanModel, SubscriptionPeriodModel } = require('../dist/models/subscription.model');
const { migrateExpertSupport, hasExpertSupport } = require('../dist/services/billing/subscription.service');

beforeAll(async () => {
  await start();
  await expert();
});
afterAll(stop);
const NOT_INCLUDED = 'Gói hiện tại chưa có chuyên gia hỗ trợ xác minh. Vui lòng nâng cấp gói để gửi yêu cầu.';

test('the default plans include expert support except the free plan', async () => {
  const plans = await PlanModel.find().select('code expertSupport').lean();
  expect(Object.fromEntries(plans.map((plan) => [plan.code, plan.expertSupport]))).toEqual({
    personal_free: false, personal_pro: true, business_starter: true, business_pro: true,
  });
});

test('a personal account on the free plan cannot send a review to an expert', async () => {
  const ctx = await reviewed({ plan: null });
  await expectError(request(ctx), NOT_INCLUDED, 403);
});

test('a personal Pro account can send a review to an expert', async () => {
  const ctx = await reviewed();
  expect((await request(ctx)).status).toBe('requested');
});

test('an organization needs a paid plan or its trial to send a review to an expert', async () => {
  const unpaid = await reviewed({ space: await business(), plan: null });
  await expectError(request(unpaid), NOT_INCLUDED, 403);
  const trial = await reviewed({ space: await business(), plan: null });
  const { BUSINESS_TRIAL_PLAN } = require('../dist/services/billing/subscription.service');
  await SubscriptionPeriodModel.create({
    orgId: trial.space.id, key: `trial-case:${trial.space.id}`, plan: BUSINESS_TRIAL_PLAN,
    startsAt: new Date(Date.now() - 60_000), endsAt: new Date(Date.now() + 7 * 24 * 60 * 60_000),
  });
  expect((await request(trial)).status).toBe('requested');
  const paid = await reviewed({ space: await business() });
  expect((await request(paid)).status).toBe('requested');
});

test('a paid period keeps the benefit it was bought with, even if the plan changes later', async () => {
  const ctx = await reviewed();
  await PlanModel.updateOne({ code: 'personal_pro' }, { $set: { expertSupport: false } });
  try {
    expect(await hasExpertSupport(ctx.space.id)).toBe(true);
    const later = await reviewed();
    expect(await hasExpertSupport(later.space.id)).toBe(false);
  } finally {
    await PlanModel.updateOne({ code: 'personal_pro' }, { $set: { expertSupport: true } });
  }
});

test('plans and periods stored before the benefit existed get their plan default once; set values are kept', async () => {
  const ctx = await reviewed({ plan: null });
  const old = await subscribe(ctx.space, 'personal_pro');
  await SubscriptionPeriodModel.collection.updateOne({ _id: old._id }, { $unset: { 'plan.expertSupport': '' } });
  await PlanModel.collection.updateOne({ code: 'business_pro' }, { $unset: { expertSupport: '' } });
  await PlanModel.updateOne({ code: 'personal_free' }, { $set: { expertSupport: true } });
  try {
    await migrateExpertSupport();
    expect((await SubscriptionPeriodModel.collection.findOne({ _id: old._id })).plan.expertSupport).toBe(true);
    expect((await PlanModel.collection.findOne({ code: 'business_pro' })).expertSupport).toBe(true);
    expect((await PlanModel.findOne({ code: 'personal_free' }).lean()).expertSupport).toBe(true);
  } finally {
    await PlanModel.updateOne({ code: 'personal_free' }, { $set: { expertSupport: false } });
  }
});

test('the verification status tells the page whether the plan includes expert support', async () => {
  const { call } = require('./helpers/experts');
  const free = await reviewed({ plan: null });
  const freeStatus = await call('get', `/reviews/${free.review}/verification`, free.requester);
  expect(freeStatus.status).toBe(200);
  expect(freeStatus.body.data).toMatchObject({ verification: null, actions: [], expertSupport: false });
  const pro = await reviewed();
  expect((await call('get', `/reviews/${pro.review}/verification`, pro.requester)).body.data.expertSupport).toBe(true);
  const refused = await call('post', `/reviews/${free.review}/verification/request`, free.requester, { consent: true });
  expect(refused.status).toBe(403);
  expect(refused.body.error).toMatchObject({ message: NOT_INCLUDED, code: 'EXPERT_PLAN_REQUIRED' });
});
