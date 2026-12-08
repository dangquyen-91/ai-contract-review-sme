// Unit test cases for SUB-17 updatePlan (UTCID01–UTCID13 in the test-case sheet).
const { start, stop, account, call, errorOf } = require('./helpers/invitations');
const { PlanModel } = require('../dist/models/subscription.model');
const { PaymentModel } = require('../dist/models/payment.model');
const { AuditEventModel } = require('../dist/models/auditEvent.model');
const { seedPlans } = require('../dist/services/billing/subscription.service');
const { updatePlan } = require('../dist/services/billing/planCatalog.service');
const mongoose = require('mongoose');

const MINUTE = 60_000;
const IN_PROGRESS = 'Đang có đơn thanh toán chưa hoàn tất cho gói này. Vui lòng thử lại khi đơn đã được thanh toán hoặc hết hạn.';
const SAME_PRICE = 'Mỗi gói cùng loại tài khoản phải có giá khác nhau, vì hệ thống dựa vào giá để xác định nâng hay hạ gói.';
let manager, sequence = 9_310_000_000_000;
beforeAll(async () => {
  await start();
  await PaymentModel.init();
  manager = await account('manager');
});
afterAll(stop);
beforeEach(async () => {
  await Promise.all([PlanModel.deleteMany({}), PaymentModel.deleteMany({}), AuditEventModel.deleteMany({})]);
  await seedPlans();
});

const plan = (code) => PlanModel.findOne({ code }).lean();
const edit = async (code, changes) => updatePlan(code, (await plan(code)).updatedAt, changes);
const order = (fields) => PaymentModel.create({
  orderCode: ++sequence, orgId: new mongoose.Types.ObjectId(), createdBy: new mongoose.Types.ObjectId(), idempotencyKey: `catalog-plan-${sequence}`,
  action: 'purchase', amount: 999000, status: 'pending', isOpen: true, expiresAt: new Date(Date.now() + 15 * MINUTE), ...fields,
});
/** Expects an AppError, or an API response, with this message, status and code. */
async function expectError(pending, message, statusCode, code) {
  const result = await Promise.resolve(pending).catch((error) => error);
  if (result && typeof result.status === 'number' && result.body) {
    expect(result.status).toBe(statusCode);
    expect(errorOf(result)).toContain(message);
    return;
  }
  expect(result).toMatchObject({ message, statusCode, ...(code ? { code } : {}) });
}

test('UTCID01: a Manager changes the price, a limit and the name; the old and new values are audited', async () => {
  const response = await call('patch', '/plan-catalog/plans/personal_pro', manager, {
    updatedAt: (await plan('personal_pro')).updatedAt, price: 129000, analysisLimit: 40, name: 'Cá nhân Pro',
  });
  expect(response.status).toBe(200);
  expect(response.body.data).toMatchObject({ code: 'personal_pro', price: 129000, analysisLimit: 40, chatLimit: 200, name: 'Cá nhân Pro' });
  const event = await AuditEventModel.findOne({ action: 'plan.update' }).lean();
  expect(event).toMatchObject({ actorRole: 'manager', target: { type: 'plan', id: 'personal_pro', label: 'Cá nhân Pro' } });
  expect(event.changes).toEqual({ name: { from: 'Personal Pro', to: 'Cá nhân Pro' }, price: { from: 99000, to: 129000 }, analysisLimit: { from: 30, to: 40 } });
});

test('UTCID02: expert support can be removed from a plan', async () => {
  const { plan: updated, changes } = await edit('business_starter', { expertSupport: false });
  expect(updated.expertSupport).toBe(false);
  expect(changes).toEqual({ expertSupport: { from: true, to: false } });
});

test('UTCID03: saving the values already stored changes nothing and records nothing', async () => {
  expect((await edit('business_pro', { price: 999000 })).changes).toEqual({});
  expect(await AuditEventModel.countDocuments()).toBe(0);
});

test('UTCID04: a paid plan at the lowest payable price of 2.000 đ is accepted', async () => {
  expect((await edit('personal_pro', { price: 2000 })).plan.price).toBe(2000);
});

test('UTCID05: a paid plan under 2.000 đ is rejected', async () => {
  await expectError(edit('personal_pro', { price: 1999 }), 'Giá gói trả phí tối thiểu 2.000 đồng.', 400);
});

test('UTCID06: the free plan cannot get a price', async () => {
  await expectError(edit('personal_free', { price: 10000 }), 'Gói miễn phí phải giữ giá 0 đồng.', 400);
});

test('UTCID07: two plans of the same audience cannot share a price; another audience may', async () => {
  await expectError(edit('business_starter', { price: 999000 }), SAME_PRICE, 400);
  expect((await edit('business_starter', { price: 1200000 })).plan.price).toBe(1200000);
  expect((await edit('personal_pro', { price: 999000 })).plan.price).toBe(999000);
});

test('UTCID08: a personal plan keeps one member and at least one drafting unit', async () => {
  await expectError(edit('personal_pro', { memberLimit: 2 }), 'Gói cá nhân chỉ có 1 thành viên.', 400);
  await expectError(edit('personal_free', { draftingLimit: 0 }), 'Gói cá nhân cần ít nhất 1 lượt soạn hợp đồng.', 400);
  expect((await edit('business_starter', { memberLimit: 8 })).plan.memberLimit).toBe(8);
});

test('UTCID09: an order waiting for payment, or paid but not activated, locks the plan', async () => {
  const waiting = await order({ planCode: 'business_pro' });
  await expectError(edit('business_pro', { price: 1099000 }), IN_PROGRESS, 409, 'PLAN_PAYMENT_IN_PROGRESS');
  await PaymentModel.updateOne({ _id: waiting._id }, { $set: { status: 'paid', paidAt: new Date(), expiresAt: new Date(Date.now() - MINUTE) } });
  await expectError(edit('business_pro', { price: 1099000 }), IN_PROGRESS, 409, 'PLAN_PAYMENT_IN_PROGRESS');
});

test('UTCID10: an expired unpaid order no longer locks the plan', async () => {
  await order({ planCode: 'business_pro', expiresAt: new Date(Date.now() - MINUTE) });
  expect((await edit('business_pro', { price: 1099000 })).plan.price).toBe(1099000);
});

test('UTCID11: an edit made on an older version is rejected instead of overwriting', async () => {
  const stale = (await plan('personal_pro')).updatedAt;
  await edit('personal_pro', { chatLimit: 300 });
  await expectError(updatePlan('personal_pro', stale, { chatLimit: 250 }), 'Gói vừa được cập nhật. Vui lòng tải lại trước khi sửa.', 409);
  expect((await plan('personal_pro')).chatLimit).toBe(300);
});

test('UTCID12: the trial plan, an unknown field and an empty change are rejected by the API', async () => {
  const updatedAt = (await plan('personal_pro')).updatedAt;
  expect((await call('patch', '/plan-catalog/plans/business_trial', manager, { updatedAt, price: 1 })).status).toBe(400);
  expect((await call('patch', '/plan-catalog/plans/personal_pro', manager, { updatedAt, currency: 'USD' })).status).toBe(400);
  await expectError(call('patch', '/plan-catalog/plans/personal_pro', manager, { updatedAt }), 'Vui lòng cập nhật ít nhất một trường.', 400);
});

test('UTCID13: only a Manager can change a plan', async () => {
  const updatedAt = (await plan('personal_pro')).updatedAt;
  for (const role of ['administrator', 'owner', 'user']) {
    expect((await call('patch', '/plan-catalog/plans/personal_pro', await account(role), { updatedAt, price: 129000 })).status).toBe(403);
  }
  expect((await plan('personal_pro')).price).toBe(99000);
});
