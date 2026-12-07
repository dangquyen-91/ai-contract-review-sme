// Unit test cases for PAY-05 cancelPayment (UTCID01–UTCID07 in the test-case sheet).
const h = require('./helpers/payments');
const provider = require('../dist/services/billing/payos.service');
const { AppError } = require('../dist/errors/AppError');

beforeAll(h.start);
afterAll(h.stop);

test('UTCID01: an unpaid order is cancelled and a new checkout is allowed', async () => {
  const w = await h.workspace();
  const code = (await h.checkout(w)).body.data.orderCode;
  const response = await h.cancel(w, code);
  expect(response.status).toBe(200);
  expect(response.body.data.status).toBe('cancelled');
  expect((await h.checkout(w)).status).toBe(201);
});

test('UTCID02: a payment that arrives before the cancellation is fulfilled instead', async () => {
  const w = await h.workspace();
  const code = (await h.checkout(w)).body.data.orderCode;
  h.paid(code);
  const response = await h.cancel(w, code);
  expect(response.body.data).toMatchObject({ status: 'paid' });
  expect(response.body.data.fulfilledAt).toBeTruthy();
});

test('UTCID03: a link that already expired is reported as expired', async () => {
  const w = await h.workspace();
  const code = (await h.checkout(w)).body.data.orderCode;
  h.remoteOrders.get(code).status = 'EXPIRED';
  provider.cancelPaymentLink.mockRejectedValueOnce(new AppError('rejected', 502, true, provider.PROVIDER_REJECTED));
  const response = await h.cancel(w, code);
  expect(response.status).toBe(200);
  expect(response.body.data.status).toBe('expired');
});

test('UTCID04: a settled order cannot be cancelled', async () => {
  const w = await h.workspace();
  const code = (await h.checkout(w)).body.data.orderCode;
  h.paid(code);
  await h.sync(w, code);
  await h.expectError(h.cancel(w, code), 'Đơn đã thanh toán không thể hủy.', 409);
});

test('UTCID05: an order code that does not exist is not found', async () => {
  const w = await h.workspace();
  await h.expectError(h.cancel(w, 999999999), 'Không tìm thấy đơn thanh toán.', 404);
});

test('UTCID06: Staff cannot cancel the order', async () => {
  const w = await h.workspace();
  const code = (await h.checkout(w)).body.data.orderCode;
  await h.expectError(h.cancel(w, code, await h.user(w.org, 'staff')),
    'Chỉ chủ tổ chức hoặc chủ tài khoản cá nhân được quản lý gói dịch vụ.', 403);
});

test('UTCID07: a signed-out request is rejected', async () => {
  const w = await h.workspace();
  await h.expectError(h.api().post(`${h.base(w)}/123456/cancel`), 'Vui lòng đăng nhập để tiếp tục.', 401);
});
