// Unit test cases for PAY-08 getPaymentReceipt (UTCID01–UTCID08 in the test-case sheet).
const { start, stop, business, personal, account, call, nextNumber, OrganizationModel } = require('./helpers/billing');
const { PaymentModel } = require('../dist/models/payment.model');
const { getPaymentReceipt } = require('../dist/services/billing/paymentReceipt.service');

beforeAll(start);
afterAll(stop);
const TAX = { taxCode: '0312345678', address: '25 Hoa Mai, phường An Khánh, TP. Hồ Chí Minh' };
/** A paid and activated order of the account; `fields` changes it. */
async function paidOrder(space, fields = {}) {
  const orderCode = nextNumber();
  return PaymentModel.create({
    orderCode, orgId: space.id, createdBy: space.owner._id, idempotencyKey: `receipt-${orderCode}`, planCode: 'business_starter',
    action: 'purchase', amount: 499000, status: 'paid', isOpen: false, paidAt: new Date(), fulfilledAt: new Date(),
    expiresAt: new Date(), ...fields,
  });
}
const receiptPath = (space, order) => `/organizations/${space.id}/payments/${order.orderCode}/receipt`;
/** Expects an AppError, or an API response, with this message, status and code. */
async function expectError(pending, message, statusCode, code) {
  const result = await Promise.resolve(pending).catch((error) => error);
  if (result && typeof result.status === 'number' && result.body) {
    expect(result.status).toBe(statusCode);
    expect(result.body.error).toMatchObject({ message, ...(code ? { code } : {}) });
    return;
  }
  expect(result).toMatchObject({ message, statusCode, ...(code ? { code } : {}) });
}

test('UTCID01: the Owner reads the receipt of a paid order with the organization tax code and address, uncached', async () => {
  const space = await business('Công ty TNHH Minh An');
  await OrganizationModel.updateOne({ _id: space.id }, { $set: TAX });
  const order = await paidOrder(space);
  const response = await call('get', receiptPath(space, order), space.owner);
  expect(response.status).toBe(200);
  expect(response.headers['cache-control']).toContain('no-store');
  expect(response.body.data).toMatchObject({
    order: { orderCode: order.orderCode, amount: 499000, planCode: 'business_starter' },
    buyer: { type: 'organization', name: 'Công ty TNHH Minh An', ...TAX },
    invoice: null,
    canRequestInvoice: true,
  });
});

test('UTCID02: an organization without a tax code still gets a receipt, with the missing details empty', async () => {
  const space = await business('Công ty Chưa Có MST');
  const receipt = await getPaymentReceipt(space.owner.id, space.id, (await paidOrder(space)).orderCode);
  expect(receipt.buyer).toMatchObject({ type: 'organization', taxCode: null, address: null });
});

test('UTCID03: a personal account gets a receipt in its own name and email, with no VAT invoice', async () => {
  const space = await personal();
  const order = await paidOrder(space, { planCode: 'personal_pro', amount: 99000 });
  const receipt = await getPaymentReceipt(space.owner.id, space.id, order.orderCode);
  expect(receipt).toMatchObject({ buyer: { type: 'personal', name: space.owner.name, email: space.owner.email }, canRequestInvoice: false });
});

test('UTCID04: once an invoice was asked for, the receipt keeps the buyer details of that moment', async () => {
  const space = await business('Công ty Cũ');
  const order = await paidOrder(space, {
    invoiceRequest: { requestedAt: new Date(), requestedBy: space.owner._id, email: 'ketoan@cu.vn', buyerName: 'Công ty Cũ', ...TAX },
  });
  await OrganizationModel.updateOne({ _id: space.id }, { $set: { name: 'Công ty Mới', taxCode: '9999999999' } });
  const receipt = await getPaymentReceipt(space.owner.id, space.id, order.orderCode);
  expect(receipt).toMatchObject({ buyer: { name: 'Công ty Cũ', taxCode: TAX.taxCode }, invoice: { email: 'ketoan@cu.vn', invoiceNumber: null }, canRequestInvoice: false });
});

test('UTCID05: a paid order waiting for activation already has a receipt', async () => {
  const space = await business();
  const order = await paidOrder(space, { fulfilledAt: null, isOpen: true });
  expect((await getPaymentReceipt(space.owner.id, space.id, order.orderCode)).order.orderCode).toBe(order.orderCode);
});

test('UTCID06: an unpaid order has no receipt', async () => {
  const space = await business();
  const order = await paidOrder(space, { status: 'pending', isOpen: true, paidAt: null, fulfilledAt: null, expiresAt: new Date(Date.now() + 60_000) });
  await expectError(getPaymentReceipt(space.owner.id, space.id, order.orderCode), 'Đơn chưa thanh toán nên chưa có biên nhận.', 409, 'PAYMENT_NOT_PAID');
});

test('UTCID07: an order of another account is not found', async () => {
  const space = await business();
  const other = await business('Công ty Khác');
  const order = await paidOrder(other);
  await expectError(getPaymentReceipt(space.owner.id, space.id, order.orderCode), 'Không tìm thấy đơn thanh toán.', 404);
});

test('UTCID08: Staff and the Owner of another organization cannot read the receipt', async () => {
  const space = await business();
  const order = await paidOrder(space);
  const staff = await account('staff', space.company._id);
  await expectError(call('get', receiptPath(space, order), staff), 'Chỉ chủ tổ chức hoặc chủ tài khoản cá nhân được quản lý gói dịch vụ.', 403);
  await expectError(call('get', receiptPath(space, order), (await business('Công ty Ngoài')).owner),
    'Bạn không thuộc tổ chức này hoặc tài khoản đã bị vô hiệu hóa.', 403);
});
