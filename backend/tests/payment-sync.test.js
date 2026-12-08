// Unit test cases for PAY-04 syncPayment (UTCID01–UTCID09 in the test-case sheet).
const h = require('./helpers/payments');
const provider = require('../dist/services/billing/payos.service');
const { AppError } = require('../dist/errors/AppError');

const rejected = () => new AppError('rejected', 502, true, provider.PROVIDER_REJECTED);
const openOrderOf = (w) => h.PaymentModel.findOne({ orgId: w.org.id, isOpen: true }).lean();
const expire = (code) => h.PaymentModel.updateOne({ orderCode: code }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
/** An order whose payment link payOS never confirmed creating. */
async function unconfirmedOrder(w) {
  provider.createPaymentLink.mockRejectedValueOnce(new Error('timeout'));
  await h.checkout(w);
  return (await openOrderOf(w)).orderCode;
}

beforeAll(h.start);
afterAll(h.stop);

test('UTCID01: a paid link is settled and the plan is activated', async () => {
  const w = await h.workspace();
  const code = (await h.checkout(w)).body.data.orderCode;
  h.paid(code);
  const response = await h.sync(w, code);
  expect(response.status).toBe(200);
  expect(response.body.data.fulfilledAt).toBeTruthy();
  expect(await h.periodsPaidBy(code)).toBe(1);
});

test('UTCID02: syncing a settled order again activates nothing more', async () => {
  const w = await h.workspace();
  const code = (await h.checkout(w)).body.data.orderCode;
  h.paid(code);
  await h.sync(w, code);
  expect((await h.sync(w, code)).status).toBe(200);
  expect(await h.periodsPaidBy(code)).toBe(1);
});

test('UTCID03: an expired link closes the order as expired', async () => {
  const w = await h.workspace();
  const code = (await h.checkout(w)).body.data.orderCode;
  h.remoteOrders.get(code).status = 'EXPIRED';
  expect((await h.sync(w, code)).body.data.status).toBe('expired');
  expect(await openOrderOf(w)).toBeNull();
});

test('UTCID04: a partial payment is kept for support and the order stays open', async () => {
  const w = await h.workspace();
  const code = (await h.checkout(w)).body.data.orderCode;
  Object.assign(h.remoteOrders.get(code), { amountPaid: 1000, status: 'CANCELLED' });
  const response = await h.sync(w, code);
  expect(response.body.data.providerError).toMatch(/Partial payment/);
  expect((await openOrderOf(w)).orderCode).toBe(code);
});

test('UTCID05: a link that does not match the stored order is rejected', async () => {
  const w = await h.workspace();
  const code = (await h.checkout(w)).body.data.orderCode;
  h.paid(code);
  h.remoteOrders.get(code).id = 'wrong-link';
  await h.expectError(h.sync(w, code), 'Thông tin đơn ở cổng thanh toán không khớp với đơn đã lưu.', 409);
  expect(await h.periodsPaidBy(code)).toBe(0);
});

test('UTCID06: an order payOS never created is kept open before its checkout window ends', async () => {
  const w = await h.workspace();
  const code = await unconfirmedOrder(w);
  provider.getPaymentLink.mockRejectedValueOnce(rejected());
  const response = await h.sync(w, code);
  expect(response.status).toBe(409);
  expect(response.body.error.code).toBe('PAYMENT_NOT_CREATED_YET');
  expect((await openOrderOf(w)).orderCode).toBe(code);
});

test('UTCID07: an order payOS never created is closed after its checkout window', async () => {
  const w = await h.workspace();
  const code = await unconfirmedOrder(w);
  await expire(code);
  provider.getPaymentLink.mockRejectedValueOnce(rejected());
  const response = await h.sync(w, code);
  expect(response.status).toBe(200);
  expect(response.body.data).toMatchObject({ status: 'failed', paidAt: null });
  expect(await openOrderOf(w)).toBeNull();
});

test('UTCID08: an order code that does not exist is not found', async () => {
  const w = await h.workspace();
  await h.expectError(h.sync(w, 999999999), 'Không tìm thấy đơn thanh toán.', 404);
});

test('UTCID09: Staff cannot sync the order', async () => {
  const w = await h.workspace();
  const code = (await h.checkout(w)).body.data.orderCode;
  await h.expectError(h.sync(w, code, await h.user(w.org, 'staff')),
    'Chỉ chủ tổ chức hoặc chủ tài khoản cá nhân được quản lý gói dịch vụ.', 403);
});
