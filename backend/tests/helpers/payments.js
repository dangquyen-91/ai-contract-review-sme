// Shared setup for the payment test cases (PAY-01 to PAY-07): the app over an in-memory
// MongoDB replica set, with payOS replaced by an in-memory provider.
// Require this file first: it sets the environment before the app is loaded.
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'payment-case-access';
process.env.JWT_REFRESH_SECRET = 'payment-case-refresh';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.PAYOS_CLIENT_ID = 'test-client';
process.env.PAYOS_API_KEY = 'test-api';
process.env.PAYOS_CHECKSUM_KEY = 'test-checksum';
process.env.GEMINI_API_KEY = '';

const request = require('supertest');
const mongoose = require('mongoose');
const { randomUUID } = require('crypto');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const { PayOS } = require('@payos/node');
const provider = require('../../dist/services/billing/payos.service');
const { createApp } = require('../../dist/app');
const { logger } = require('../../dist/config/logger');
logger.silent = true;
const { PaymentModel } = require('../../dist/models/payment.model');
const { OrganizationModel } = require('../../dist/models/organization.model');
const { UserModel } = require('../../dist/models/user.model');
const { MembershipModel } = require('../../dist/models/membership.model');
const { SubscriptionPeriodModel, initializeSubscriptionModels } = require('../../dist/models/subscription.model');
const { seedPlans } = require('../../dist/services/billing/subscription.service');
const { seedTopUpPacks } = require('../../dist/services/billing/topUp.service');
const { seedDefaultRoles } = require('../../dist/services/identity/role.service');
const { sessionFor } = require('../../dist/services/identity/auth.service');

const signer = new PayOS({ clientId: 'test', apiKey: 'test', checksumKey: 'test-checksum', logLevel: 'off' });
/** Payment links as payOS would hold them, by order code. */
const remoteOrders = new Map();
let app, repl;

async function start() {
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(repl.getUri());
  await seedDefaultRoles();
  await initializeSubscriptionModels();
  await Promise.all([PaymentModel.init(), OrganizationModel.init(), UserModel.init()]);
  await seedPlans();
  await seedTopUpPacks();
  app = createApp();
  jest.spyOn(provider, 'createPaymentLink').mockImplementation(async (input) => {
    const id = `link-${input.orderCode}`;
    remoteOrders.set(input.orderCode, {
      id, orderCode: input.orderCode, amount: input.amount, amountPaid: 0, amountRemaining: input.amount,
      status: 'PENDING', transactions: [],
    });
    return {
      ...input, paymentLinkId: id, currency: 'VND', status: 'PENDING',
      checkoutUrl: `https://pay.payos.vn/test/${id}`, qrCode: 'test-qr',
    };
  });
  jest.spyOn(provider, 'getPaymentLink').mockImplementation(async (code) => ({ ...remoteOrders.get(code) }));
  jest.spyOn(provider, 'cancelPaymentLink').mockImplementation(async (code) => {
    const remote = remoteOrders.get(code);
    if (remote.status !== 'PAID') remote.status = 'CANCELLED';
    return { ...remote };
  });
}
async function stop() {
  jest.restoreAllMocks();
  await mongoose.disconnect();
  if (repl) await repl.stop();
}

/** A signed-in account; organization roles are memberships. */
async function user(org, role = 'owner', fields = {}) {
  const account = await UserModel.create({
    name: 'Người kiểm thử', email: `${randomUUID()}@example.com`, passwordHash: 'unused', emailVerifiedAt: new Date(), ...fields,
  });
  if (org?._id && ['owner', 'staff'].includes(role)) await MembershipModel.create({ userId: account._id, orgId: org._id, role });
  if (['manager', 'administrator', 'expert'].includes(role)) await UserModel.updateOne({ _id: account._id }, { platformRole: role });
  account.testToken = (await sessionFor(await UserModel.findById(account._id))).accessToken;
  return account;
}
/** A billing workspace: an organization with its Owner, or a personal account. */
async function workspace(personal = false, name = 'Công ty Thanh Toán') {
  if (personal) {
    const owner = await user(null, 'user');
    return { org: { _id: owner._id, id: owner.id }, owner };
  }
  const org = await OrganizationModel.create({ name, verification: { status: 'verified' } });
  return { org, owner: await user(org, 'owner') };
}

const api = () => request(app);
const auth = (account) => `Bearer ${account.testToken}`;
const base = (w) => `/api/v1/organizations/${w.org.id}/payments`;
const checkout = (w, body = { planCode: 'business_starter', action: 'purchase' }, key = randomUUID(), account = w.owner) =>
  request(app).post(base(w)).set('Authorization', auth(account)).set('Idempotency-Key', key).send(body);
const list = (w, account = w.owner, query = '') => request(app).get(`${base(w)}${query}`).set('Authorization', auth(account));
const read = (w, code, account = w.owner) => request(app).get(`${base(w)}/${code}`).set('Authorization', auth(account));
const sync = (w, code, account = w.owner) => request(app).post(`${base(w)}/${code}/sync`).set('Authorization', auth(account));
const cancel = (w, code, account = w.owner) => request(app).post(`${base(w)}/${code}/cancel`).set('Authorization', auth(account));

/** Marks the payOS link as fully paid. */
function paid(code) {
  const remote = remoteOrders.get(code);
  Object.assign(remote, { status: 'PAID', amountPaid: remote.amount, amountRemaining: 0 });
}
/** A webhook body for the order, signed with the checksum key like payOS does. */
async function event(code, overrides = {}) {
  const remote = remoteOrders.get(code);
  const data = {
    orderCode: code, amount: remote.amount, paymentLinkId: remote.id, currency: 'VND', code: '00', desc: 'success',
    description: 'LawScan', accountNumber: 'test-bank', reference: 'test-reference', transactionDateTime: '2026-11-28 10:00:00',
    ...overrides,
  };
  return { code: '00', desc: 'success', success: true, data, signature: await signer.crypto.createSignatureFromObj(data, 'test-checksum') };
}
const webhook = (body) => request(app).post('/api/v1/payments/payos/webhook').send(body);
const periodsPaidBy = (code) => SubscriptionPeriodModel.countDocuments({ paymentReference: `payos:${code}` });

/** Expects an HTTP error response with this status and message. */
async function expectError(responsePromise, message, status) {
  const response = await responsePromise;
  expect(response.status).toBe(status);
  expect(response.body.error?.message).toBe(message);
  return response;
}

module.exports = {
  start, stop, user, workspace, api, auth, base, checkout, list, read, sync, cancel, paid, event, webhook,
  periodsPaidBy, expectError, remoteOrders, randomUUID, PaymentModel, OrganizationModel, UserModel,
  MembershipModel, SubscriptionPeriodModel,
};
