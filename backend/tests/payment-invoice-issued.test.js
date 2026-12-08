// Unit test cases for PAY-10 markInvoiceIssued (UTCID01–UTCID07 in the test-case sheet).
const { start, stop, business, account, call, nextNumber, OrganizationModel } = require('./helpers/billing');
const { PaymentModel } = require('../dist/models/payment.model');
const { AuditEventModel } = require('../dist/models/auditEvent.model');
const { requestInvoice, markInvoiceIssued, getPaymentReceipt } = require('../dist/services/billing/paymentReceipt.service');

let manager;
beforeAll(async () => {
  await start();
  manager = await account('manager');
});
afterAll(stop);
const TAX = { taxCode: '0312345678', address: '25 Hoa Mai, phường An Khánh, TP. Hồ Chí Minh' };
async function paidOrder(space) {
  const orderCode = nextNumber();
  return PaymentModel.create({
    orderCode, orgId: space.id, createdBy: space.owner._id, idempotencyKey: `invoice-issued-${orderCode}`, planCode: 'business_starter',
    action: 'purchase', amount: 499000, status: 'paid', isOpen: false, paidAt: new Date(), fulfilledAt: new Date(), expiresAt: new Date(),
  });
}
/** A paid order of an organization whose Owner asked for a VAT invoice. */
async function requested(name = 'Công ty Kế Toán') {
  const space = await business(name);
  await OrganizationModel.updateOne({ _id: space.id }, { $set: TAX });
  const order = await paidOrder(space);
  await requestInvoice(space.owner.id, space.id, order.orderCode, 'ketoan@ketoan.vn');
  return { space, order };
}
const issue = (order, user = manager, invoiceNumber = 'C26TAA-0000123') =>
  call('patch', `/payments/${order.orderCode}/invoice`, user, { invoiceNumber });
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

test('UTCID01: a Manager records the invoice number; the Owner sees it on the receipt', async () => {
  const { space, order } = await requested();
  const response = await issue(order);
  expect(response.status).toBe(200);
  expect(response.body.data).toMatchObject({ invoiceNumber: 'C26TAA-0000123', issuedAt: expect.any(String), buyerName: 'Công ty Kế Toán' });
  expect((await getPaymentReceipt(space.owner.id, space.id, order.orderCode)).invoice.invoiceNumber).toBe('C26TAA-0000123');
});

test('UTCID02: the issue is recorded in the Owner activity log, with LawScan as the one who issued it', async () => {
  const { space, order } = await requested();
  await issue(order);
  expect(await AuditEventModel.findOne({ action: 'payment.invoice_issued', orgId: space.id }).lean())
    .toMatchObject({ actorRole: 'manager', changes: { invoiceNumber: 'C26TAA-0000123' } });
  const log = await call('get', `/organizations/${space.id}/activity?group=payment`, space.owner);
  expect(log.body.data[0]).toMatchObject({ action: 'payment.invoice_issued', actor: { name: 'LawScan', email: null } });
});

test('UTCID03: the Manager list moves the order from "to issue" to "issued"', async () => {
  const { order } = await requested();
  const codes = async (invoice) => (await call('get', `/payments?invoice=${invoice}&limit=100`, manager)).body.data.map((item) => item.orderCode);
  expect(await codes('requested')).toContain(order.orderCode);
  await issue(order);
  expect(await codes('requested')).not.toContain(order.orderCode);
  expect(await codes('issued')).toContain(order.orderCode);
});

test('UTCID04: an invoice already recorded cannot be recorded again', async () => {
  const { order } = await requested();
  await markInvoiceIssued(manager.id, order.orderCode, 'C26TAA-0000123');
  await expectError(markInvoiceIssued(manager.id, order.orderCode, 'C26TAA-0000999'), 'Hoá đơn của đơn này đã được ghi nhận.', 409, 'INVOICE_NOT_PENDING');
});

test('UTCID05: an order without an invoice request cannot get an invoice number', async () => {
  const order = await paidOrder(await business());
  await expectError(markInvoiceIssued(manager.id, order.orderCode, 'C26TAA-0000123'), 'Đơn này chưa có yêu cầu xuất hoá đơn.', 409, 'INVOICE_NOT_PENDING');
});

test('UTCID06: an unknown order and an empty invoice number are rejected', async () => {
  await expectError(markInvoiceIssued(manager.id, 9_999_999_999, 'C26TAA-0000123'), 'Không tìm thấy đơn thanh toán.', 404);
  const { order } = await requested();
  expect((await issue(order, manager, '   ')).status).toBe(400);
});

test('UTCID07: the Owner and an Administrator cannot record an invoice', async () => {
  const { space, order } = await requested();
  expect((await issue(order, space.owner)).status).toBe(403);
  expect((await issue(order, await account('administrator'))).status).toBe(403);
  expect((await PaymentModel.findById(order._id).lean()).invoiceRequest.invoiceNumber).toBeFalsy();
});
