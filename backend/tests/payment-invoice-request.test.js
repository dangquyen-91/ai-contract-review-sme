// Unit test cases for PAY-09 requestInvoice (UTCID01–UTCID08 in the test-case sheet).
const { start, stop, business, personal, account, call, nextNumber, OrganizationModel } = require('./helpers/billing');
const { PaymentModel } = require('../dist/models/payment.model');
const { AuditEventModel } = require('../dist/models/auditEvent.model');
const { requestInvoice } = require('../dist/services/billing/paymentReceipt.service');

beforeAll(start);
afterAll(stop);
const TAX = { taxCode: '0312345678', address: '25 Hoa Mai, phường An Khánh, TP. Hồ Chí Minh' };
const DETAILS_MISSING = 'Vui lòng bổ sung mã số thuế và địa chỉ tổ chức trong phần Quản trị trước khi yêu cầu xuất hoá đơn.';
async function paidOrder(space, fields = {}) {
  const orderCode = nextNumber();
  return PaymentModel.create({
    orderCode, orgId: space.id, createdBy: space.owner._id, idempotencyKey: `invoice-request-${orderCode}`, planCode: 'business_starter',
    action: 'purchase', amount: 499000, status: 'paid', isOpen: false, paidAt: new Date(), fulfilledAt: new Date(),
    expiresAt: new Date(), ...fields,
  });
}
/** An organization with its tax code and address, and one paid order. */
async function billable(name = 'Công ty Hoá Đơn') {
  const space = await business(name);
  await OrganizationModel.updateOne({ _id: space.id }, { $set: TAX });
  return { space, order: await paidOrder(space) };
}
const ask = (space, order, user = space.owner, body = { email: 'ketoan@hoadon.vn' }) =>
  call('post', `/organizations/${space.id}/payments/${order.orderCode}/invoice-request`, user, body);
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

test('UTCID01: the Owner asks for a VAT invoice; it is made out to the organization and the receipt is returned', async () => {
  const { space, order } = await billable();
  const response = await ask(space, order);
  expect(response.status).toBe(201);
  expect(response.body.data).toMatchObject({
    canRequestInvoice: false,
    invoice: { email: 'ketoan@hoadon.vn', buyerName: 'Công ty Hoá Đơn', ...TAX, issuedAt: null, invoiceNumber: null },
  });
});

test('UTCID02: the request is recorded for the Owner activity log with the tax code and email', async () => {
  const { space, order } = await billable();
  await requestInvoice(space.owner.id, space.id, order.orderCode, 'ketoan@hoadon.vn');
  const event = await AuditEventModel.findOne({ action: 'payment.invoice_requested', orgId: space.id }).lean();
  expect(event).toMatchObject({ actorRole: 'owner', target: { type: 'payment', id: String(order.orderCode) } });
  expect(event.changes).toEqual({ taxCode: TAX.taxCode, email: 'ketoan@hoadon.vn' });
});

test('UTCID03: the email is trimmed and stored in lower case', async () => {
  const { space, order } = await billable();
  expect((await ask(space, order, space.owner, { email: '  KeToan@HoaDon.VN ' })).body.data.invoice.email).toBe('ketoan@hoadon.vn');
});

test('UTCID04: an order already asked for cannot be asked for again', async () => {
  const { space, order } = await billable();
  await requestInvoice(space.owner.id, space.id, order.orderCode, 'ketoan@hoadon.vn');
  await expectError(requestInvoice(space.owner.id, space.id, order.orderCode, 'khac@hoadon.vn'),
    'Đơn này đã được yêu cầu xuất hoá đơn.', 409, 'INVOICE_ALREADY_REQUESTED');
});

test('UTCID05: an organization without a tax code or address cannot ask yet', async () => {
  const space = await business();
  const order = await paidOrder(space);
  await expectError(requestInvoice(space.owner.id, space.id, order.orderCode, 'a@b.vn'), DETAILS_MISSING, 400, 'INVOICE_DETAILS_MISSING');
  await OrganizationModel.updateOne({ _id: space.id }, { $set: { taxCode: TAX.taxCode } });
  await expectError(requestInvoice(space.owner.id, space.id, order.orderCode, 'a@b.vn'), DETAILS_MISSING, 400, 'INVOICE_DETAILS_MISSING');
});

test('UTCID06: a personal account cannot ask for a VAT invoice', async () => {
  const space = await personal();
  const order = await paidOrder(space, { planCode: 'personal_pro', amount: 99000 });
  await expectError(requestInvoice(space.owner.id, space.id, order.orderCode, 'a@b.vn'),
    'Hoá đơn GTGT chỉ xuất cho tổ chức có mã số thuế.', 400, 'INVOICE_ORGANIZATION_ONLY');
});

test('UTCID07: an unpaid order and an invalid email are rejected', async () => {
  const { space } = await billable();
  const unpaid = await paidOrder(space, { status: 'pending', isOpen: true, paidAt: null, fulfilledAt: null, expiresAt: new Date(Date.now() + 60_000) });
  await expectError(requestInvoice(space.owner.id, space.id, unpaid.orderCode, 'a@b.vn'), 'Đơn chưa thanh toán nên chưa có biên nhận.', 409, 'PAYMENT_NOT_PAID');
  expect((await ask(space, (await paidOrder(space)), space.owner, { email: 'khong-phai-email' })).status).toBe(400);
});

test('UTCID08: Staff cannot ask for the invoice of the organization', async () => {
  const { space, order } = await billable();
  const staff = await account('staff', space.company._id);
  await expectError(ask(space, order, staff), 'Chỉ chủ tổ chức hoặc chủ tài khoản cá nhân được quản lý gói dịch vụ.', 403);
  expect((await PaymentModel.findById(order._id).lean()).invoiceRequest).toBeFalsy();
});
