// A paid order has a receipt; an organization asks for a VAT invoice and a Manager records it once issued.
const { start, stop, business, personal, account, call, nextNumber, OrganizationModel } = require('./helpers/billing');
const { PaymentModel } = require('../dist/models/payment.model');
const { AuditEventModel } = require('../dist/models/auditEvent.model');

beforeAll(start);
afterAll(stop);
const TAX = { taxCode: '0312345678', address: '25 Hoa Mai, phường An Khánh, TP. Hồ Chí Minh' };
async function paidOrder(space, fields = {}) {
  const orderCode = nextNumber();
  return PaymentModel.create({
    orderCode, orgId: space.id, createdBy: space.owner._id, idempotencyKey: `invoice-${orderCode}`, planCode: 'business_starter',
    action: 'purchase', amount: 499000, status: 'paid', isOpen: false, paidAt: new Date(), fulfilledAt: new Date(),
    expiresAt: new Date(), ...fields,
  });
}
const path = (space, order, end = 'receipt') => `/organizations/${space.id}/payments/${order.orderCode}/${end}`;
const request = (space, order, user = space.owner, email = 'ketoan@minhan.vn') => call('post', path(space, order, 'invoice-request'), user, { email });

test('a paid order of an organization has a receipt with the tax code and address, and can ask for an invoice', async () => {
  const space = await business('Công ty TNHH Minh An');
  await OrganizationModel.updateOne({ _id: space.id }, { $set: TAX });
  const order = await paidOrder(space);
  const receipt = await call('get', path(space, order), space.owner);
  expect(receipt.status).toBe(200);
  expect(receipt.headers['cache-control']).toContain('no-store');
  expect(receipt.body.data).toMatchObject({
    order: { orderCode: order.orderCode, amount: 499000, planCode: 'business_starter' },
    buyer: { type: 'organization', name: 'Công ty TNHH Minh An', ...TAX },
    invoice: null,
    canRequestInvoice: true,
  });
});

test('asking for an invoice saves the buyer details of that moment, once, and is recorded for the Owner', async () => {
  const space = await business('Công ty Hoá Đơn');
  await OrganizationModel.updateOne({ _id: space.id }, { $set: TAX });
  const order = await paidOrder(space);
  const response = await request(space, order);
  expect(response.status).toBe(201);
  expect(response.body.data).toMatchObject({ canRequestInvoice: false, invoice: { email: 'ketoan@minhan.vn', buyerName: 'Công ty Hoá Đơn', ...TAX, issuedAt: null } });
  // Later changes to the organization do not change the invoice already asked for.
  await OrganizationModel.updateOne({ _id: space.id }, { $set: { name: 'Tên mới', taxCode: '9999999999' } });
  expect((await call('get', path(space, order), space.owner)).body.data.buyer).toMatchObject({ name: 'Công ty Hoá Đơn', taxCode: TAX.taxCode });
  const again = await request(space, order);
  expect(again.status).toBe(409);
  expect(again.body.error.code).toBe('INVOICE_ALREADY_REQUESTED');
  expect(await AuditEventModel.findOne({ action: 'payment.invoice_requested', orgId: space.id }).lean()).toMatchObject({ actorRole: 'owner', target: { id: String(order.orderCode) } });
});

test('an invoice needs the tax code and address of the organization', async () => {
  const space = await business();
  const order = await paidOrder(space);
  const response = await request(space, order);
  expect(response.status).toBe(400);
  expect(response.body.error.code).toBe('INVOICE_DETAILS_MISSING');
});

test('a personal account gets a receipt but no VAT invoice', async () => {
  const space = await personal();
  const order = await paidOrder(space, { planCode: 'personal_pro', amount: 99000 });
  const receipt = await call('get', path(space, order), space.owner);
  expect(receipt.body.data).toMatchObject({ buyer: { type: 'personal', name: space.owner.name, email: space.owner.email }, canRequestInvoice: false });
  expect((await request(space, order)).body.error.code).toBe('INVOICE_ORGANIZATION_ONLY');
});

test('an unpaid order has no receipt, and Staff or other accounts cannot read one', async () => {
  const space = await business();
  const unpaid = await paidOrder(space, { status: 'pending', isOpen: true, paidAt: null, fulfilledAt: null, expiresAt: new Date(Date.now() + 60_000) });
  expect((await call('get', path(space, unpaid), space.owner)).body.error.code).toBe('PAYMENT_NOT_PAID');
  const paid = await paidOrder(space, { idempotencyKey: 'second-order' });
  const staff = await account('staff', space.company._id);
  expect((await call('get', path(space, paid), staff)).status).toBe(403);
  expect((await call('get', path(space, paid), (await business('Khác')).owner)).status).toBe(403);
});

test('a Manager lists invoices to issue and records the invoice number once', async () => {
  const space = await business('Công ty Kế Toán');
  await OrganizationModel.updateOne({ _id: space.id }, { $set: TAX });
  const order = await paidOrder(space);
  await request(space, order);
  const manager = await account('manager');
  const pending = await call('get', '/manager/payments?invoice=requested', manager);
  expect(pending.body.data.map((item) => item.orderCode)).toContain(order.orderCode);
  expect(pending.body.data.find((item) => item.orderCode === order.orderCode).invoiceRequest).toMatchObject({ taxCode: TAX.taxCode, issuedAt: null });
  const issued = await call('patch', `/manager/payments/${order.orderCode}/invoice`, manager, { invoiceNumber: 'C26TAA-0000123' });
  expect(issued.status).toBe(200);
  expect(issued.body.data).toMatchObject({ invoiceNumber: 'C26TAA-0000123', issuedAt: expect.any(String) });
  expect((await call('patch', `/manager/payments/${order.orderCode}/invoice`, manager, { invoiceNumber: 'X' })).body.error.code).toBe('INVOICE_NOT_PENDING');
  expect((await call('get', '/manager/payments?invoice=requested', manager)).body.data.map((item) => item.orderCode)).not.toContain(order.orderCode);
  expect((await call('get', path(space, order), space.owner)).body.data.invoice.invoiceNumber).toBe('C26TAA-0000123');
  // The Owner sees it in the activity log, with LawScan as the one who issued it.
  const log = await call('get', `/organizations/${space.id}/activity?group=payment`, space.owner);
  expect(log.body.data[0]).toMatchObject({ action: 'payment.invoice_issued', actor: { name: 'LawScan' }, changes: { invoiceNumber: 'C26TAA-0000123' } });
  expect((await call('patch', `/manager/payments/${order.orderCode}/invoice`, space.owner, { invoiceNumber: 'X' })).status).toBe(403);
});
