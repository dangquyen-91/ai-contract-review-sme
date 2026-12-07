// Unit test cases for SUB-21 updateBusinessTrial (UTCID01–UTCID12 in the test-case sheet).
const { DAY, start, stop, call, errorOf, account, business, mongoose, SubscriptionPeriodModel, expectError } = require('./helpers/billing');
const { TrialPlanModel } = require('../dist/models/subscription.model');
const { AuditEventModel } = require('../dist/models/auditEvent.model');
const { seedPlans, grantBusinessTrial, quotePlanCheckout } = require('../dist/services/billing/subscription.service');
const { updateBusinessTrial } = require('../dist/services/billing/planCatalog.service');

const STALE = 'Gói vừa được cập nhật. Vui lòng tải lại trước khi sửa.';
let manager;

beforeAll(async () => {
  await start();
  manager = await account('manager');
});
afterAll(stop);
beforeEach(async () => {
  await Promise.all([TrialPlanModel.deleteMany({}), AuditEventModel.deleteMany({ action: /^plan\./ })]);
  await seedPlans();
});

const trial = () => TrialPlanModel.findOne({ code: 'business_trial' }).lean();
const edit = async (changes, user = manager) =>
  call('patch', '/plan-catalog/trial', user, { updatedAt: (await trial()).updatedAt, ...changes });
const grant = (space, now = new Date()) =>
  mongoose.connection.transaction((session) => grantBusinessTrial(space.id, space.owner.id, session, now));
const trialOf = (space) => SubscriptionPeriodModel.findOne({ key: `trial:${space.owner.id}` }).lean();

test('UTCID01: the Manager sees the business trial with its default length and limits; it is not on the price list', async () => {
  const response = await call('get', '/plan-catalog', manager);
  expect(response.status).toBe(200);
  expect(response.body.data.trial).toMatchObject({
    code: 'business_trial', name: 'Dùng thử doanh nghiệp', price: 0, durationDays: 7,
    analysisLimit: 5, draftingLimit: 5, chatLimit: 30, memberLimit: 3,
  });
  expect(response.body.data.plans.map((plan) => plan.code)).not.toContain('business_trial');
  expect((await call('get', '/plans')).body.data.map((plan) => plan.code)).not.toContain('business_trial');
});

test('UTCID02: a Manager changes the length, units and seats; the old and new values are audited', async () => {
  const response = await edit({ durationDays: 14, analysisLimit: 10, draftingLimit: 8, chatLimit: 60, memberLimit: 5 });
  expect(response.status).toBe(200);
  expect(response.body.data).toMatchObject({ durationDays: 14, analysisLimit: 10, draftingLimit: 8, chatLimit: 60, memberLimit: 5, price: 0 });
  expect(await AuditEventModel.findOne({ action: 'plan.update' }).lean()).toMatchObject({
    actorRole: 'manager',
    target: { type: 'plan', id: 'business_trial', label: 'Dùng thử doanh nghiệp' },
    changes: { durationDays: { from: 7, to: 14 }, memberLimit: { from: 3, to: 5 }, chatLimit: { from: 30, to: 60 } },
  });
});

test('UTCID03: an organization created afterwards receives the new trial', async () => {
  await edit({ durationDays: 14, analysisLimit: 10, chatLimit: 60, memberLimit: 5 });
  const space = await business();
  const now = new Date();
  expect(await grant(space, now)).toBe(true);
  const period = await trialOf(space);
  expect(period.plan).toMatchObject({ code: 'business_trial', price: 0, analysisLimit: 10, draftingLimit: 5, chatLimit: 60, memberLimit: 5 });
  expect(period.endsAt - period.startsAt).toBe(14 * DAY);
});

test('UTCID04: a trial already running keeps the length and limits it started with', async () => {
  const space = await business();
  expect(await grant(space)).toBe(true);
  const before = await trialOf(space);
  await edit({ durationDays: 3, analysisLimit: 1 });
  const after = await trialOf(space);
  expect(after.plan.analysisLimit).toBe(5);
  expect(after.endsAt).toEqual(before.endsAt);
});

test('UTCID05: saving the values already stored changes nothing and records nothing', async () => {
  const response = await edit({ durationDays: 7, memberLimit: 3 });
  expect(response.status).toBe(200);
  expect(await AuditEventModel.countDocuments({ action: /^plan\./ })).toBe(0);
});

test('UTCID06: a trial of 1 day and of 30 days is accepted; 0 and 31 days are rejected', async () => {
  expect((await edit({ durationDays: 1 })).body.data.durationDays).toBe(1);
  expect((await edit({ durationDays: 30 })).body.data.durationDays).toBe(30);
  expect((await edit({ durationDays: 0 })).status).toBe(400);
  expect((await edit({ durationDays: 31 })).status).toBe(400);
  expect((await trial()).durationDays).toBe(30);
});

test('UTCID07: a trial without any review, drafting or chat unit is rejected', async () => {
  const response = await edit({ analysisLimit: 0, draftingLimit: 0, chatLimit: 0 });
  expect(response.status).toBe(400);
  expect(errorOf(response)).toBe('Gói dùng thử cần ít nhất 1 lượt rà soát, soạn hoặc chat.');
  expect((await edit({ analysisLimit: 0, draftingLimit: 0, chatLimit: 1 })).status).toBe(200);
});

test('UTCID08: no seats, a price, a name or expert support cannot be set on the trial', async () => {
  expect((await edit({ memberLimit: 0 })).status).toBe(400);
  for (const field of [{ price: 99000 }, { name: 'Dùng thử dài' }, { expertSupport: false }]) {
    expect((await edit(field)).status).toBe(400);
  }
  expect(await trial()).toMatchObject({ price: 0, memberLimit: 3, name: 'Dùng thử doanh nghiệp' });
});

test('UTCID09: an edit made on an older version is rejected instead of overwriting', async () => {
  const stale = (await trial()).updatedAt;
  await TrialPlanModel.updateOne({ code: 'business_trial' }, { $set: { chatLimit: 40 } });
  await expectError(updateBusinessTrial(stale, { chatLimit: 50 }), STALE, 409);
  expect((await trial()).chatLimit).toBe(40);
});

test('UTCID10: an empty change is rejected', async () => {
  const response = await edit({});
  expect(response.status).toBe(400);
  expect(errorOf(response)).toBe('Vui lòng cập nhật ít nhất một trường.');
});

test('UTCID11: the trial still cannot be bought', async () => {
  const space = await business();
  await expectError(quotePlanCheckout(space.owner.id, space.id, 'business_trial'), 'Không tìm thấy gói dịch vụ.', 404);
});

test('UTCID12: only a Manager can change the trial', async () => {
  for (const role of ['administrator', 'owner', 'user']) {
    expect((await edit({ durationDays: 10 }, await account(role))).status).toBe(403);
  }
  const response = await call('patch', '/plan-catalog/trial', undefined, { updatedAt: new Date(), durationDays: 10 });
  expect(response.status).toBe(401);
  expect((await trial()).durationDays).toBe(7);
});
