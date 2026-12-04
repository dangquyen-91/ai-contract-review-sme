// Managers edit the prices and limits of the plans and top-up packs.
const { start, stop, account, call, errorOf } = require('./helpers/invitations');
const { PlanModel, TopUpPackModel } = require('../dist/models/subscription.model');
const { PaymentModel } = require('../dist/models/payment.model');
const { AuditEventModel } = require('../dist/models/auditEvent.model');
const { seedPlans } = require('../dist/services/billing/subscription.service');
const { seedTopUpPacks } = require('../dist/services/billing/topUp.service');
const { listPlanCatalog, updatePlan, updateTopUpPack } = require('../dist/services/billing/planCatalog.service');
const mongoose = require('mongoose');

const MINUTE = 60_000;
let manager, sequence = 0;
beforeAll(async () => {
  await start();
  await PaymentModel.init();
  manager = await account('manager');
});
afterAll(stop);
beforeEach(async () => {
  await Promise.all([PlanModel.deleteMany({}), TopUpPackModel.deleteMany({}), PaymentModel.deleteMany({}), AuditEventModel.deleteMany({})]);
  await seedPlans();
  await seedTopUpPacks();
});
const plan = (code) => PlanModel.findOne({ code }).lean();
const pack = (code) => TopUpPackModel.findOne({ code }).lean();
const editPlan = async (code, changes) => updatePlan(code, (await plan(code)).updatedAt, changes);
const order = (fields) => PaymentModel.create({
  orderCode: ++sequence, orgId: new mongoose.Types.ObjectId(), createdBy: new mongoose.Types.ObjectId(), idempotencyKey: `catalog-${sequence}`,
  action: 'purchase', amount: 99000, status: 'pending', expiresAt: new Date(Date.now() + 15 * MINUTE), ...fields,
});
const expectError = async (pending, message, statusCode) => expect(await pending.catch((error) => error)).toMatchObject({ message, statusCode });

test('the catalog lists the sellable plans and packs with the orders that lock them, without the trial', async () => {
  await order({ planCode: 'personal_pro' });
  const { plans, topUpPacks } = await listPlanCatalog();
  expect(plans.map((item) => item.code).sort()).toEqual(['business_pro', 'business_starter', 'personal_free', 'personal_pro']);
  expect(plans.find((item) => item.code === 'personal_pro').openOrders).toBe(1);
  expect(topUpPacks).toHaveLength(6);
  expect(topUpPacks.every((item) => item.openOrders === 0)).toBe(true);
});

test('a Manager changes a plan price and limits, and the change is audited with old and new values', async () => {
  const response = await call('patch', '/manager/plan-catalog/plans/personal_pro', manager, {
    updatedAt: (await plan('personal_pro')).updatedAt, price: 129000, analysisLimit: 40, name: 'Cá nhân Pro',
  });
  expect(response.status).toBe(200);
  expect(response.body.data).toMatchObject({ code: 'personal_pro', price: 129000, analysisLimit: 40, chatLimit: 200, name: 'Cá nhân Pro' });
  const event = await AuditEventModel.findOne({ action: 'plan.update' }).lean();
  expect(event).toMatchObject({ actorRole: 'manager', target: { type: 'plan', id: 'personal_pro', label: 'Cá nhân Pro' } });
  expect(event.changes).toEqual({ name: { from: 'Personal Pro', to: 'Cá nhân Pro' }, price: { from: 99000, to: 129000 }, analysisLimit: { from: 30, to: 40 } });
});

test('saving the same values changes nothing and records nothing', async () => {
  const result = await editPlan('business_pro', { price: 999000 });
  expect(result.changes).toEqual({});
  expect(await AuditEventModel.countDocuments()).toBe(0);
});

test('the free plan stays free and paid plans keep a payable price', async () => {
  await expectError(editPlan('personal_free', { price: 10000 }), 'Gói miễn phí phải giữ giá 0 đồng.', 400);
  await expectError(editPlan('personal_pro', { price: 1000 }), 'Giá gói trả phí tối thiểu 2.000 đồng.', 400);
});

test('a higher plan must stay more expensive than the lower plan of the same audience', async () => {
  await expectError(editPlan('business_starter', { price: 999000 }), 'Giá gói cao hơn phải lớn hơn giá gói thấp hơn cùng loại tài khoản.', 400);
  await expectError(editPlan('business_pro', { price: 400000 }), 'Giá gói cao hơn phải lớn hơn giá gói thấp hơn cùng loại tài khoản.', 400);
  expect((await editPlan('business_starter', { price: 599000 })).plan.price).toBe(599000);
});

test('personal plans keep one member and at least one drafting unit', async () => {
  await expectError(editPlan('personal_pro', { memberLimit: 2 }), 'Gói cá nhân chỉ có 1 thành viên.', 400);
  await expectError(editPlan('personal_free', { draftingLimit: 0 }), 'Gói cá nhân cần ít nhất 1 lượt soạn hợp đồng.', 400);
  expect((await editPlan('business_starter', { memberLimit: 8 })).plan.memberLimit).toBe(8);
});

test('an order waiting for payment or paid but not activated locks its plan; an expired one does not', async () => {
  const waiting = await order({ planCode: 'business_pro' });
  const message = 'Đang có đơn thanh toán chưa hoàn tất cho gói này. Vui lòng thử lại khi đơn đã được thanh toán hoặc hết hạn.';
  await expectError(editPlan('business_pro', { price: 1099000 }), message, 409);
  await PaymentModel.updateOne({ _id: waiting._id }, { $set: { status: 'paid', paidAt: new Date(), expiresAt: new Date(Date.now() - MINUTE) } });
  await expectError(editPlan('business_pro', { price: 1099000 }), message, 409);
  await PaymentModel.updateOne({ _id: waiting._id }, { $set: { status: 'pending', expiresAt: new Date(Date.now() - MINUTE) }, $unset: { paidAt: 1 } });
  expect((await editPlan('business_pro', { price: 1099000 })).plan.price).toBe(1099000);
});

test('an edit made on an older version is rejected instead of overwriting', async () => {
  const stale = (await plan('personal_pro')).updatedAt;
  await editPlan('personal_pro', { chatLimit: 300 });
  await expectError(updatePlan('personal_pro', stale, { chatLimit: 250 }), 'Gói vừa được cập nhật. Vui lòng tải lại trước khi sửa.', 409);
  expect((await plan('personal_pro')).chatLimit).toBe(300);
});

test('a Manager changes a top-up pack, which is audited and locked by its open orders', async () => {
  const response = await call('patch', '/manager/plan-catalog/top-up-packs/personal_chat_100', manager, {
    updatedAt: (await pack('personal_chat_100')).updatedAt, units: 120, price: 35000,
  });
  expect(response.status).toBe(200);
  expect(response.body.data).toMatchObject({ code: 'personal_chat_100', units: 120, price: 35000 });
  expect((await AuditEventModel.findOne({ action: 'plan.update_top_up' }).lean()).changes).toEqual({ units: { from: 100, to: 120 }, price: { from: 29000, to: 35000 } });
  await order({ purpose: 'top_up', packCode: 'business_chat_300' });
  await expectError(updateTopUpPack('business_chat_300', (await pack('business_chat_300')).updatedAt, { price: 120000 }),
    'Đang có đơn thanh toán chưa hoàn tất cho gói này. Vui lòng thử lại khi đơn đã được thanh toán hoặc hết hạn.', 409);
  await expectError(updateTopUpPack('personal_drafting_10', (await pack('personal_drafting_10')).updatedAt, { price: 1500 }), 'Giá gói mua thêm tối thiểu 2.000 đồng.', 400);
});

test('only Managers can open or change the catalog, and requests are validated', async () => {
  for (const role of ['administrator', 'user', 'expert']) {
    const someone = await account(role);
    expect((await call('get', '/manager/plan-catalog', someone)).status).toBe(403);
  }
  const updatedAt = (await plan('personal_pro')).updatedAt;
  const unknownField = await call('patch', '/manager/plan-catalog/plans/personal_pro', manager, { updatedAt, currency: 'USD' });
  expect(unknownField.status).toBe(400);
  expect((await call('patch', '/manager/plan-catalog/plans/business_trial', manager, { updatedAt, price: 1 })).status).toBe(400);
  const empty = await call('patch', '/manager/plan-catalog/plans/personal_pro', manager, { updatedAt });
  expect(empty.status).toBe(400);
  expect(errorOf(empty)).toContain('Vui lòng cập nhật ít nhất một trường.');
  const listed = await call('get', '/manager/plan-catalog', manager);
  expect(listed.status).toBe(200);
  expect(listed.headers['cache-control']).toContain('no-store');
});
