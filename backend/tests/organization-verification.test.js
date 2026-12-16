// Business license verification: the Owner submits, a Manager approves, rejects or withdraws.
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'organization-verification-access';
process.env.JWT_REFRESH_SECRET = 'organization-verification-refresh';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
let mockUploads = 0;
jest.mock('../dist/services/contract/storage.service', () => ({
  ...jest.requireActual('../dist/services/contract/storage.service'),
  uploadPrivateFile: jest.fn(async () => ({ key: `license-${++mockUploads}`, resourceType: 'raw', deliveryType: 'private' })),
  deleteContractFile: jest.fn(async () => undefined),
  createFileDownloadLink: jest.fn((file) => ({ url: `https://storage.test/${file.key}`, expiresAt: new Date() })),
}));
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const request = require('supertest');
const { createApp } = require('../dist/app');
const { logger } = require('../dist/config/logger');
logger.silent = true;
const storage = require('../dist/services/contract/storage.service');
const { OrganizationModel } = require('../dist/models/organization.model');
const { UserModel } = require('../dist/models/user.model');
const { MembershipModel } = require('../dist/models/membership.model');
const { AuditEventModel } = require('../dist/models/auditEvent.model');
const { initializeSubscriptionModels } = require('../dist/models/subscription.model');
const { seedPlans, quotePlanCheckout, getSubscription, grantBusinessTrial, assertOrganizationMayUseAi, BUSINESS_TRIAL_PLAN } = require('../dist/services/billing/subscription.service');
const { reserveUsage } = require('../dist/services/billing/usage.service');
const { SubscriptionPeriodModel } = require('../dist/models/subscription.model');
const { ContractModel } = require('../dist/models/contract.model');
const { seedDefaultRoles } = require('../dist/services/identity/role.service');
const { createAccount } = require('./helpers/accounts');

let repl, app, manager, sequence = 0;
const PDF = Buffer.from('%PDF-1.4 license');
const account = (role, orgId) => createAccount({ role, orgId, email: `verify-${++sequence}@example.com` });
async function company(taxCode = String(1000000000 + ++sequence)) {
  const org = await OrganizationModel.create({ name: 'Công ty Xác Thực', taxCode });
  return { org, owner: await account('owner', org._id) };
}
const bearer = (user) => `Bearer ${user.testSession.accessToken}`;
const url = (org, suffix = '') => `/api/v1/organizations/${org.id}${suffix}`;
const submit = (org, user, buffer = PDF, contentType = 'application/pdf') =>
  request(app).post(url(org, '/verification')).set('Authorization', bearer(user)).attach('file', buffer, { filename: 'gpkd.pdf', contentType });
const review = (org, body, user = manager) =>
  request(app).patch(url(org, '/verification')).set('Authorization', bearer(user)).send(body);
const statusOf = async (org) => (await OrganizationModel.findById(org._id)).verification?.status;
async function pending(taxCode) {
  const item = await company(taxCode);
  const response = await submit(item.org, item.owner);
  expect(response.status).toBe(200);
  return { ...item, submittedAt: response.body.data.verification.submittedAt };
}

beforeAll(async () => {
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(repl.getUri());
  await seedDefaultRoles();
  await initializeSubscriptionModels();
  await Promise.all([UserModel.init(), MembershipModel.init(), OrganizationModel.init(), AuditEventModel.init()]);
  await seedPlans();
  app = createApp();
  manager = await account('manager');
});
afterAll(async () => {
  await mongoose.disconnect();
  if (repl) await repl.stop();
});
beforeEach(() => storage.deleteContractFile.mockClear());

test('an unverified organization cannot buy a plan until a Manager approves its license', async () => {
  const { org, owner } = await company();
  expect(await quotePlanCheckout(owner.id, org.id, 'business_starter')).toMatchObject({ action: 'purchase', blockCode: 'ORGANIZATION_NOT_VERIFIED', blockStatus: 403 });
  const sent = await submit(org, owner);
  expect(sent.body.data.verification).toMatchObject({ status: 'pending', fileName: 'gpkd.pdf', reason: null });
  expect(JSON.stringify(sent.body)).not.toContain('license-');
  const approved = await review(org, { decision: 'approve', submittedAt: sent.body.data.verification.submittedAt });
  expect(approved.status).toBe(200);
  expect(approved.body.data.verification.status).toBe('verified');
  expect((await quotePlanCheckout(owner.id, org.id, 'business_starter')).blockCode).toBeNull();
  const actions = (await AuditEventModel.find({ orgId: org._id }).sort({ _id: 1 })).map((event) => event.action);
  expect(actions).toEqual(['organization.verification_submit', 'organization.verification_approve']);
  expect((await submit(org, owner)).status).toBe(409);
});

test('a rejection needs a reason, which the Owner sees, and a new license can be sent', async () => {
  const { org, owner, submittedAt } = await pending();
  expect((await review(org, { decision: 'reject', submittedAt })).status).toBe(400);
  expect((await review(org, { decision: 'reject', submittedAt, reason: 'Ảnh bị mờ' })).status).toBe(200);
  const seen = await request(app).get(url(org)).set('Authorization', bearer(owner));
  expect(seen.body.data.verification).toMatchObject({ status: 'rejected', reason: 'Ảnh bị mờ' });
  const again = await submit(org, owner);
  expect(again.body.data.verification).toMatchObject({ status: 'pending', reason: null });
  expect(storage.deleteContractFile).toHaveBeenCalledTimes(1);
});

test('a Manager cannot decide a submission that was replaced after they opened it', async () => {
  const { org, owner, submittedAt } = await pending();
  await new Promise((resolve) => setTimeout(resolve, 5));
  await submit(org, owner);
  expect((await review(org, { decision: 'approve', submittedAt })).status).toBe(409);
  expect(await statusOf(org)).toBe('pending');
});

test('one tax code is verified for one organization, whatever its separators', async () => {
  const first = await pending('0312345678-001');
  const second = await pending('0312345678001');
  expect((await review(first.org, { decision: 'approve', submittedAt: first.submittedAt })).status).toBe(200);
  const clash = await review(second.org, { decision: 'approve', submittedAt: second.submittedAt });
  expect(clash.status).toBe(409);
  expect(clash.body.error.code).toBe('TAX_CODE_ALREADY_VERIFIED');
  expect(await statusOf(second.org)).toBe('pending');
  // Withdrawing the first approval frees the tax code.
  expect((await review(first.org, { decision: 'reject', submittedAt: first.submittedAt, reason: 'Giấy phép giả mạo' })).status).toBe(200);
  expect((await review(second.org, { decision: 'approve', submittedAt: second.submittedAt })).status).toBe(200);
});

test('changing the name or tax code asks for a new check; other fields do not', async () => {
  const { org, owner, submittedAt } = await pending();
  await review(org, { decision: 'approve', submittedAt });
  const patch = (body) => request(app).patch(url(org)).set('Authorization', bearer(owner)).send(body);
  expect((await patch({ industry: 'Xây dựng', name: org.name })).body.data.verification.status).toBe('verified');
  expect((await patch({ name: 'Công ty Khác Hẳn' })).body.data.verification.status).toBe('unverified');
  expect(storage.deleteContractFile).toHaveBeenCalledTimes(1);
});

test('only the Owner submits, only a Manager decides, and outsiders never open the license', async () => {
  const { org, owner, submittedAt } = await pending();
  const other = await company();
  const staff = await account('staff', org._id);
  expect((await submit(org, staff)).status).toBe(403);
  expect((await submit(org, other.owner)).status).toBe(403);
  expect((await review(org, { decision: 'approve', submittedAt }, owner)).status).toBe(403);
  const open = (user) => request(app).get(url(org, '/verification/document')).set('Authorization', bearer(user));
  expect((await open(other.owner)).status).toBe(403);
  expect((await open(staff)).status).toBe(403);
  expect((await open(owner)).status).toBe(200);
  expect((await open(manager)).body.data).toMatchObject({ fileName: 'gpkd.pdf', mimeType: 'application/pdf' });
});

test('files that are not a real PDF or image are refused', async () => {
  const { org, owner } = await company();
  expect((await submit(org, owner, Buffer.from('not a pdf'))).status).toBe(400);
  expect((await submit(org, owner, Buffer.from('text'), 'text/plain')).status).toBe(400);
  expect(await statusOf(org)).toBeUndefined();
});

test('the Manager list filters by verification status', async () => {
  const fresh = await company();
  const waiting = await pending();
  const list = async (status) =>
    (await request(app).get(`/api/v1/organizations?limit=100&verification=${status}`).set('Authorization', bearer(manager))).body.data.map((item) => item.id);
  expect(await list('unverified')).toContain(fresh.org.id);
  expect(await list('unverified')).not.toContain(waiting.org.id);
  expect(await list('pending')).toContain(waiting.org.id);
});

const DAY = 24 * 60 * 60 * 1000;
const trialOf = (owner) => SubscriptionPeriodModel.findOne({ key: `trial:${owner.id}` }).lean();
async function chat(org, owner) {
  const contract = await ContractModel.create({ ownerType: 'organization', orgId: org._id, uploadedBy: owner._id, title: 'Hợp đồng' });
  return reserveUsage({ orgId: org.id, userId: owner.id, contractId: contract.id, kind: 'chat', idempotencyKey: `chat-${++sequence}`, payload: {} });
}

test('AI is closed until approval, which starts the full 7-day trial', async () => {
  const { org, owner, submittedAt } = await pending();
  await expect(chat(org, owner)).rejects.toMatchObject({ statusCode: 403, code: 'ORGANIZATION_NOT_VERIFIED' });
  await expect(assertOrganizationMayUseAi(org.id)).rejects.toMatchObject({ code: 'ORGANIZATION_NOT_VERIFIED' });
  expect(await getSubscription(owner.id, org.id)).toMatchObject({ status: 'unsubscribed', verificationRequired: true, trial: null });
  const before = Date.now();
  await review(org, { decision: 'approve', submittedAt });
  const trial = await trialOf(owner);
  expect(trial.startsAt.getTime()).toBeGreaterThanOrEqual(before);
  expect(trial.endsAt - trial.startsAt).toBe(7 * DAY);
  expect(await getSubscription(owner.id, org.id)).toMatchObject({ status: 'active', verificationRequired: false, plan: { code: 'business_trial' } });
  expect((await chat(org, owner)).replayed).toBe(false);
  await expect(assertOrganizationMayUseAi(org.id)).resolves.toBeUndefined();
});

test('a trial granted before this rule restarts once, keeping its used units', async () => {
  const { org, owner, submittedAt } = await pending();
  await mongoose.connection.transaction((session) => grantBusinessTrial(org.id, owner.id, session, new Date(Date.now() - 9 * DAY)));
  await SubscriptionPeriodModel.updateOne({ key: `trial:${owner.id}` }, { $set: { analysisUsed: 2 } });
  await review(org, { decision: 'approve', submittedAt });
  const first = await trialOf(owner);
  expect(first.analysisUsed).toBe(2);
  expect(first.endsAt.getTime()).toBeGreaterThan(Date.now() + 6 * DAY);
  // Withdrawn and approved again: the trial closes meanwhile and is not extended.
  await review(org, { decision: 'reject', submittedAt, reason: 'Cần kiểm tra lại' });
  await expect(chat(org, owner)).rejects.toMatchObject({ code: 'ORGANIZATION_NOT_VERIFIED' });
  const again = await submit(org, owner);
  await review(org, { decision: 'approve', submittedAt: again.body.data.verification.submittedAt });
  expect((await trialOf(owner)).endsAt).toEqual(first.endsAt);
});

test('an owner who spent the trial on another organization gets no second one', async () => {
  const { org, owner, submittedAt } = await pending();
  await mongoose.connection.transaction((session) => grantBusinessTrial(new mongoose.Types.ObjectId(), owner.id, session));
  expect((await review(org, { decision: 'approve', submittedAt })).status).toBe(200);
  expect(await SubscriptionPeriodModel.exists({ orgId: org._id })).toBeNull();
});

test('a paid plan keeps AI open without verification and gets no trial on approval', async () => {
  const { org, owner, submittedAt } = await pending();
  await SubscriptionPeriodModel.create({ orgId: org._id, key: `paid:${org.id}`, plan: { ...BUSINESS_TRIAL_PLAN, code: 'business_starter', price: 199000 }, startsAt: new Date(Date.now() - DAY), endsAt: new Date(Date.now() + DAY) });
  expect((await chat(org, owner)).replayed).toBe(false);
  await expect(assertOrganizationMayUseAi(org.id)).resolves.toBeUndefined();
  await review(org, { decision: 'approve', submittedAt });
  expect(await trialOf(owner)).toBeNull();
});

describe('releasing a tax code', () => {
  const TAX = '0300588569';
  const address = { provinceCode: '01', wardCode: '00004', addressLine: '12 Hoàng Hoa Thám' };
  const create = (user) =>
    request(app).post('/api/v1/organizations').set('Authorization', bearer(user)).send({ name: 'Công ty Thật', taxCode: TAX, industry: 'Xây dựng', addressDetails: address });
  const release = (org, body, user = manager) =>
    request(app).post(url(org, '/tax-code/release')).set('Authorization', bearer(user)).send(body);
  const edit = (org, owner, taxCode) => request(app).patch(url(org)).set('Authorization', bearer(owner)).send({ taxCode });
  const reason = 'Mạo danh doanh nghiệp khác';

  test('the real company can register a code taken by someone who never sent a license', async () => {
    const { org, owner } = await company(TAX);
    const real = await account('user');
    expect((await create(real)).status).toBe(409);
    const released = await release(org, { taxCode: TAX, reason });
    expect(released.status).toBe(200);
    expect(released.body.data).toMatchObject({ taxCode: null, verification: { status: 'rejected', reason } });
    const event = await AuditEventModel.findOne({ action: 'organization.tax_code_release', orgId: org._id });
    expect(event.changes).toMatchObject({ taxCode: TAX, reason });
    // The previous holder can neither take it back nor send a license without a tax code.
    const back = await edit(org, owner, '0300588569');
    expect(back.status).toBe(403);
    expect(back.body.error.code).toBe('TAX_CODE_BLOCKED');
    expect((await submit(org, owner)).status).toBe(400);
    expect((await create(real)).status).toBe(201);
    expect((await edit(org, owner, '0101248141')).body.data.verification.status).toBe('unverified');
    await OrganizationModel.deleteMany({ taxCode: { $in: [TAX, '0101248141'] } });
  });

  test('a verified organization loses its approval and AI with the code', async () => {
    const { org, owner, submittedAt } = await pending(TAX);
    await review(org, { decision: 'approve', submittedAt });
    expect((await release(org, { taxCode: TAX, reason })).status).toBe(200);
    expect((await OrganizationModel.findById(org._id)).verification.taxCode).toBeUndefined();
    await expect(chat(org, owner)).rejects.toMatchObject({ code: 'ORGANIZATION_NOT_VERIFIED' });
  });

  test('it needs a Manager, a reason and the code currently shown', async () => {
    const { org, owner } = await company(TAX);
    expect((await release(org, { taxCode: TAX, reason }, owner)).status).toBe(403);
    expect((await release(org, { taxCode: TAX, reason: 'x' })).status).toBe(400);
    expect((await release(org, { taxCode: '0101248141', reason })).status).toBe(409);
    expect((await OrganizationModel.findById(org._id)).taxCode).toBe(TAX);
  });
});
