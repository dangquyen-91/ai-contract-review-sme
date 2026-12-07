// Unit test cases for SUB-18 updateTopUpPack (UTCID01–UTCID09 in the test-case sheet).
const { start, stop, account, call, errorOf } = require('./helpers/invitations');
const { TopUpPackModel } = require('../dist/models/subscription.model');
const { PaymentModel } = require('../dist/models/payment.model');
const { AuditEventModel } = require('../dist/models/auditEvent.model');
const { seedTopUpPacks } = require('../dist/services/billing/topUp.service');
const { updateTopUpPack } = require('../dist/services/billing/planCatalog.service');
const mongoose = require('mongoose');

const MINUTE = 60_000;
const IN_PROGRESS = 'Đang có đơn thanh toán chưa hoàn tất cho gói này. Vui lòng thử lại khi đơn đã được thanh toán hoặc hết hạn.';
let manager, sequence = 9_320_000_000_000;
beforeAll(async () => {
  await start();
  await PaymentModel.init();
  manager = await account('manager');
});
afterAll(stop);
beforeEach(async () => {
  await Promise.all([TopUpPackModel.deleteMany({}), PaymentModel.deleteMany({}), AuditEventModel.deleteMany({})]);
  await seedTopUpPacks();
});

const pack = (code) => TopUpPackModel.findOne({ code }).lean();
const edit = async (code, changes) => updateTopUpPack(code, (await pack(code)).updatedAt, changes);
const order = (fields) => PaymentModel.create({
  orderCode: ++sequence, orgId: new mongoose.Types.ObjectId(), createdBy: new mongoose.Types.ObjectId(), idempotencyKey: `catalog-pack-${sequence}`,
  purpose: 'top_up', action: 'purchase', amount: 99000, status: 'pending', isOpen: true, expiresAt: new Date(Date.now() + 15 * MINUTE), ...fields,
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

test('UTCID01: a Manager changes the units and price of a pack; the change is audited', async () => {
  const response = await call('patch', '/plan-catalog/top-up-packs/personal_chat_100', manager, {
    updatedAt: (await pack('personal_chat_100')).updatedAt, units: 120, price: 35000,
  });
  expect(response.status).toBe(200);
  expect(response.body.data).toMatchObject({ code: 'personal_chat_100', units: 120, price: 35000 });
  const event = await AuditEventModel.findOne({ action: 'plan.update_top_up' }).lean();
  expect(event).toMatchObject({ actorRole: 'manager', target: { type: 'top_up_pack', id: 'personal_chat_100' } });
  expect(event.changes).toEqual({ units: { from: 100, to: 120 }, price: { from: 29000, to: 35000 } });
});

test('UTCID02: the name of a pack can be changed alone', async () => {
  expect((await edit('business_analysis_50', { name: '+50 lượt rà soát doanh nghiệp' })).pack.name).toBe('+50 lượt rà soát doanh nghiệp');
});

test('UTCID03: saving the values already stored changes nothing and records nothing', async () => {
  expect((await edit('personal_drafting_10', { price: 49000, units: 10 })).changes).toEqual({});
  expect(await AuditEventModel.countDocuments()).toBe(0);
});

test('UTCID04: a pack at the lowest payable price of 2.000 đ is accepted', async () => {
  expect((await edit('personal_drafting_10', { price: 2000 })).pack.price).toBe(2000);
});

test('UTCID05: a pack under 2.000 đ is rejected', async () => {
  await expectError(edit('personal_drafting_10', { price: 1999 }), 'Giá gói mua thêm tối thiểu 2.000 đồng.', 400);
});

test('UTCID06: an open order of the pack locks it; an expired one does not', async () => {
  const open = await order({ packCode: 'business_chat_300' });
  await expectError(edit('business_chat_300', { price: 120000 }), IN_PROGRESS, 409, 'PLAN_PAYMENT_IN_PROGRESS');
  await PaymentModel.updateOne({ _id: open._id }, { $set: { expiresAt: new Date(Date.now() - MINUTE) } });
  expect((await edit('business_chat_300', { price: 120000 })).pack.price).toBe(120000);
});

test('UTCID07: an edit made on an older version is rejected instead of overwriting', async () => {
  const stale = (await pack('personal_analysis_10')).updatedAt;
  await edit('personal_analysis_10', { units: 12 });
  await expectError(updateTopUpPack('personal_analysis_10', stale, { units: 15 }), 'Gói vừa được cập nhật. Vui lòng tải lại trước khi sửa.', 409);
  expect((await pack('personal_analysis_10')).units).toBe(12);
});

test('UTCID08: an unknown pack, zero units and an empty change are rejected by the API', async () => {
  const updatedAt = (await pack('personal_chat_100')).updatedAt;
  expect((await call('patch', '/plan-catalog/top-up-packs/personal_gift_1', manager, { updatedAt, price: 9000 })).status).toBe(400);
  expect((await call('patch', '/plan-catalog/top-up-packs/personal_chat_100', manager, { updatedAt, units: 0 })).status).toBe(400);
  await expectError(call('patch', '/plan-catalog/top-up-packs/personal_chat_100', manager, { updatedAt }), 'Vui lòng cập nhật ít nhất một trường.', 400);
});

test('UTCID09: only a Manager can change a pack', async () => {
  const updatedAt = (await pack('personal_chat_100')).updatedAt;
  for (const role of ['administrator', 'owner', 'user']) {
    expect((await call('patch', '/plan-catalog/top-up-packs/personal_chat_100', await account(role), { updatedAt, price: 35000 })).status).toBe(403);
  }
  expect((await pack('personal_chat_100')).price).toBe(29000);
});
