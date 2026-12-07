// Unit test cases for PAY-06 receivePaymentWebhook (UTCID01–UTCID08 in the test-case sheet).
const h = require('./helpers/payments');
const { AuditEventModel } = require('../dist/models/auditEvent.model');

const BAD_SIGNATURE = 'Chữ ký webhook payOS không hợp lệ.';

beforeAll(h.start);
afterAll(h.stop);

test('UTCID01: a signed payment notice settles the order, activates the plan and is audited as the system', async () => {
  const w = await h.workspace();
  const code = (await h.checkout(w)).body.data.orderCode;
  h.paid(code);
  expect((await h.webhook(await h.event(code))).status).toBe(200);
  expect(await h.PaymentModel.findOne({ orderCode: code }).lean()).toMatchObject({ status: 'paid', isOpen: false });
  expect(await h.periodsPaidBy(code)).toBe(1);
  expect(await AuditEventModel.exists({ action: 'payment.fulfilled', 'target.id': String(code), actorRole: 'system' })).toBeTruthy();
});

test('UTCID02: the same notice delivered three times activates one period', async () => {
  const w = await h.workspace();
  const code = (await h.checkout(w)).body.data.orderCode;
  h.paid(code);
  const body = await h.event(code);
  const responses = await Promise.all([h.webhook(body), h.webhook(body), h.webhook(body)]);
  expect(responses.map((r) => r.status)).toEqual([200, 200, 200]);
  expect(await h.periodsPaidBy(code)).toBe(1);
});

test('UTCID03: a notice whose amount was changed after signing is rejected', async () => {
  const w = await h.workspace();
  const code = (await h.checkout(w)).body.data.orderCode;
  h.paid(code);
  const body = await h.event(code);
  body.data.amount = 1;
  await h.expectError(h.webhook(body), BAD_SIGNATURE, 400);
  expect(await h.periodsPaidBy(code)).toBe(0);
});

test('UTCID04: an empty notice is rejected', async () => {
  await h.expectError(h.webhook({}), BAD_SIGNATURE, 400);
});

test('UTCID05: a signed notice for an unknown order (payOS setup probe) is accepted and changes nothing', async () => {
  const w = await h.workspace();
  const code = (await h.checkout(w)).body.data.orderCode;
  h.paid(code);
  const probe = await h.event(code, { orderCode: 123 });
  expect((await h.webhook(probe)).status).toBe(200);
  expect((await h.PaymentModel.findOne({ orderCode: code }).lean()).paidAt).toBeFalsy();
});

test('UTCID06: a payment of the wrong amount never activates the plan', async () => {
  const w = await h.workspace();
  const code = (await h.checkout(w)).body.data.orderCode;
  h.paid(code);
  h.remoteOrders.get(code).amountPaid = 1;
  await h.expectError(h.webhook(await h.event(code)), 'Số tiền đã thanh toán không khớp với đơn; cần bộ phận hỗ trợ kiểm tra.', 409);
  expect(await h.periodsPaidBy(code)).toBe(0);
});

test('UTCID07: a payment that cannot be activated is kept, reported and audited', async () => {
  const w = await h.workspace();
  const code = (await h.checkout(w)).body.data.orderCode;
  // Business Starter allows 5 members: 6 members block the activation.
  for (let i = 0; i < 5; i++) await h.user(w.org, 'staff');
  h.paid(code);
  await h.expectError(h.webhook(await h.event(code)),
    'Đã nhận thanh toán nhưng chưa kích hoạt xong. Hãy bấm kiểm tra lại; không thanh toán thêm.', 503);
  const order = await h.PaymentModel.findOne({ orderCode: code }).lean();
  expect(order.paidAt).toBeTruthy();
  expect(order.fulfilledAt).toBeFalsy();
  expect(await AuditEventModel.exists({ action: 'payment.activation_failed', 'target.id': String(code) })).toBeTruthy();
});

test('UTCID08: after the blocking members leave, syncing activates the kept payment once', async () => {
  const w = await h.workspace();
  const code = (await h.checkout(w)).body.data.orderCode;
  const extra = [];
  for (let i = 0; i < 5; i++) extra.push(await h.user(w.org, 'staff'));
  h.paid(code);
  await h.webhook(await h.event(code));
  await h.MembershipModel.deleteMany({ userId: { $in: extra.map((u) => u._id) } });
  expect((await h.sync(w, code)).body.data.fulfilledAt).toBeTruthy();
  expect(await h.periodsPaidBy(code)).toBe(1);
});
