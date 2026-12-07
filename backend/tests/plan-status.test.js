// Unit test cases for SUB-20 setPlanStatus (UTCID01–UTCID12 in the test-case sheet).
const { start, stop, call, errorOf, account, business, addPeriod, schedule, expectError, PaymentModel } = require('./helpers/billing');
const { PlanModel } = require('../dist/models/subscription.model');
const { AuditEventModel } = require('../dist/models/auditEvent.model');
const {
  seedPlans, quotePlanCheckout, scheduleDowngrade, getSubscription,
} = require('../dist/services/billing/subscription.service');
const { setPlanStatus } = require('../dist/services/billing/planCatalog.service');
const mongoose = require('mongoose');

const MINUTE = 60_000;
const OFF_SALE = 'Gói này đã ngừng bán. Vui lòng chọn gói khác.';
let manager, sequence = 9_320_000_000_000;

beforeAll(async () => {
  await start();
  manager = await account('manager');
});
afterAll(stop);
beforeEach(async () => {
  await Promise.all([PlanModel.deleteMany({}), AuditEventModel.deleteMany({ action: /^plan\./ })]);
  await seedPlans();
});

const plan = (code) => PlanModel.findOne({ code }).lean();
const setStatus = async (code, isActive, user = manager) =>
  call('patch', `/plan-catalog/plans/${code}/status`, user, { updatedAt: (await plan(code)).updatedAt, isActive });
const takeOffSale = async (code) => setPlanStatus(code, (await plan(code)).updatedAt, false);
const onSale = async () => (await call('get', '/plans')).body.data.map((item) => item.code);

test('UTCID01: a Manager takes a plan off sale; it leaves the price list, stays in the catalog and is audited', async () => {
  const response = await setStatus('business_pro', false);
  expect(response.status).toBe(200);
  expect(response.body.data).toMatchObject({ code: 'business_pro', isActive: false });
  expect(await onSale()).not.toContain('business_pro');
  expect((await call('get', '/plan-catalog', manager)).body.data.plans.find((item) => item.code === 'business_pro').isActive).toBe(false);
  expect(await AuditEventModel.findOne({ action: 'plan.deactivate' }).lean()).toMatchObject({
    target: { type: 'plan', id: 'business_pro' }, changes: { isActive: { from: true, to: false } },
  });
});

test('UTCID02: a plan off sale cannot be bought or renewed', async () => {
  await takeOffSale('business_pro');
  const fresh = await business();
  expect(await quotePlanCheckout(fresh.owner.id, fresh.id, 'business_pro')).toMatchObject({
    action: 'purchase', blockReason: OFF_SALE, blockCode: 'PLAN_NOT_AVAILABLE', blockStatus: 409,
  });
  const onPro = await business();
  await addPeriod(onPro, 'business_pro', { from: -25, to: 5 });
  expect(await quotePlanCheckout(onPro.owner.id, onPro.id, 'business_pro')).toMatchObject({ action: 'renew', blockCode: 'PLAN_NOT_AVAILABLE' });
  expect((await getSubscription(onPro.owner.id, onPro.id)).renewal).toMatchObject({ status: 'open', payable: false, offSale: true });
});

test('UTCID03: a plan off sale cannot be chosen for a downgrade', async () => {
  await PlanModel.create({
    code: 'business_basic', name: 'Doanh nghiệp Cơ bản', audience: 'business', price: 299000,
    analysisLimit: 100, draftingLimit: 50, chatLimit: 500, memberLimit: 5,
  });
  await takeOffSale('business_basic');
  const space = await business();
  await addPeriod(space, 'business_starter', { from: -10, to: 20 });
  await expectError(scheduleDowngrade(space.owner.id, space.id, 'business_basic'), OFF_SALE, 409, 'PLAN_NOT_AVAILABLE');
});

test('UTCID04: a downgrade scheduled before the plan went off sale can still be paid as the renewal', async () => {
  const space = await business();
  const current = await addPeriod(space, 'business_pro', { from: -25, to: 5 });
  await schedule(space, 'business_starter', current.endsAt);
  await takeOffSale('business_starter');
  expect(await quotePlanCheckout(space.owner.id, space.id, 'business_starter')).toMatchObject({ action: 'renew', amount: 499000, blockReason: null });
});

test('UTCID05: an account on a plan taken off sale keeps its current period', async () => {
  const space = await business();
  const current = await addPeriod(space, 'business_pro', { from: -10, to: 20 });
  await takeOffSale('business_pro');
  expect(await getSubscription(space.owner.id, space.id)).toMatchObject({ periodId: current.id, plan: { code: 'business_pro' } });
});

test('UTCID06: a plan put back on sale is listed and can be bought again', async () => {
  await takeOffSale('business_pro');
  const response = await setStatus('business_pro', true);
  expect(response.status).toBe(200);
  expect(response.body.data.isActive).toBe(true);
  expect(await onSale()).toContain('business_pro');
  const fresh = await business();
  expect(await quotePlanCheckout(fresh.owner.id, fresh.id, 'business_pro')).toMatchObject({ blockReason: null });
  expect(await AuditEventModel.exists({ action: 'plan.activate', 'target.id': 'business_pro' })).toBeTruthy();
});

test('UTCID07: setting the status a plan already has changes nothing and records nothing', async () => {
  const response = await setStatus('business_pro', true);
  expect(response.status).toBe(200);
  expect(await AuditEventModel.countDocuments({ action: /^plan\./ })).toBe(0);
});

test('UTCID08: the free personal plan cannot be taken off sale', async () => {
  const response = await setStatus('personal_free', false);
  expect(response.status).toBe(400);
  expect(errorOf(response)).toBe('Gói miễn phí cá nhân không thể ngừng bán.');
});

test('UTCID09: the last paid plan on sale for an audience cannot be taken off sale', async () => {
  await expectError(takeOffSale('personal_pro'), 'Cần giữ ít nhất một gói trả phí đang bán cho loại tài khoản này.', 409, 'LAST_PLAN_ON_SALE');
  await takeOffSale('business_pro');
  await expectError(takeOffSale('business_starter'), 'Cần giữ ít nhất một gói trả phí đang bán cho loại tài khoản này.', 409, 'LAST_PLAN_ON_SALE');
});

test('UTCID10: an order waiting for payment locks the plan; an older version of the plan is rejected', async () => {
  const stale = (await plan('business_pro')).updatedAt;
  await PaymentModel.create({
    orderCode: ++sequence, orgId: new mongoose.Types.ObjectId(), createdBy: new mongoose.Types.ObjectId(), idempotencyKey: `status-${sequence}`,
    planCode: 'business_pro', action: 'purchase', amount: 999000, status: 'pending', isOpen: true, expiresAt: new Date(Date.now() + 15 * MINUTE),
  });
  await expectError(takeOffSale('business_pro'),
    'Đang có đơn thanh toán chưa hoàn tất cho gói này. Vui lòng thử lại khi đơn đã được thanh toán hoặc hết hạn.', 409, 'PLAN_PAYMENT_IN_PROGRESS');
  await PaymentModel.deleteMany({ planCode: 'business_pro' });
  await PlanModel.updateOne({ code: 'business_pro' }, { $set: { chatLimit: 4100 } });
  await expectError(setPlanStatus('business_pro', stale, false), 'Gói vừa được cập nhật. Vui lòng tải lại trước khi sửa.', 409);
  expect((await plan('business_pro')).isActive).toBe(true);
});

test('UTCID11: an unknown plan is not found and the business trial cannot be managed', async () => {
  const updatedAt = (await plan('business_pro')).updatedAt;
  const unknown = await call('patch', '/plan-catalog/plans/business_gold/status', manager, { updatedAt, isActive: false });
  expect(unknown.status).toBe(404);
  expect(errorOf(unknown)).toBe('Không tìm thấy gói dịch vụ.');
  expect((await call('patch', '/plan-catalog/plans/business_trial/status', manager, { updatedAt, isActive: false })).status).toBe(400);
  expect((await call('patch', '/plan-catalog/plans/business_pro/status', manager, { updatedAt, isActive: 'no' })).status).toBe(400);
});

test('UTCID12: only a Manager can change whether a plan is on sale', async () => {
  for (const role of ['administrator', 'owner', 'user']) {
    expect((await setStatus('business_pro', false, await account(role))).status).toBe(403);
  }
  const response = await call('patch', '/plan-catalog/plans/business_pro/status', undefined, { updatedAt: new Date(), isActive: false });
  expect(response.status).toBe(401);
  expect((await plan('business_pro')).isActive).toBe(true);
});
