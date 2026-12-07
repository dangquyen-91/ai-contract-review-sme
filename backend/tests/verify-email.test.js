// Unit test cases for AUTH-02 completeEmailVerification (UTCID01–UTCID08 in the test-case sheet).
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'verify-email-test-access';
process.env.JWT_REFRESH_SECRET = 'verify-email-test-refresh';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.GEMINI_API_KEY = '';
jest.mock('../dist/services/email/email.service', () => ({
  ensureEmailConfigured: jest.fn(),
  sendEmail: jest.fn().mockResolvedValue(undefined),
}));
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const { createApp } = require('../dist/app');
const { logger } = require('../dist/config/logger');
logger.silent = true;
const { UserModel } = require('../dist/models/user.model');
const { MembershipModel } = require('../dist/models/membership.model');
const { seedDefaultRoles } = require('../dist/services/identity/role.service');
const { sendEmail } = require('../dist/services/email/email.service');
const verifications = require('./helpers/otpStore').otpStore('email-verification');

let repl, app, serial = 0, ip = 0;
const password = 'VerifyEmailTest123!';
const UNAVAILABLE = 'Mã xác minh đã hết hạn hoặc không còn hiệu lực. Vui lòng gửi lại mã.';
const lastCode = () => sendEmail.mock.calls.at(-1)[0].text.match(/\b\d{6}\b/)[0];
const wrongFor = (code) => (code === '999999' ? '000000' : '999999');
const post = (path, body) =>
  request(app).post(`/api/v1/auth/${path}`).set('X-Forwarded-For', `198.51.100.${++ip}`).send(body);
async function register(extra = {}) {
  const email = `verify-${++serial}@example.com`;
  const response = await post('register', { name: 'Verify user', email, password, ...extra });
  expect(response.status).toBe(202);
  return { email, challengeId: response.body.data.challengeId, code: lastCode() };
}
const verify = (challengeId, code) => post('verify-email', { challengeId, code });
const expectError = (response, message, status) => {
  expect(response.status).toBe(status);
  expect(response.body.error.message).toBe(message);
};

beforeAll(async () => {
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(repl.getUri());
  await seedDefaultRoles();
  await UserModel.init();
  app = createApp();
  app.set('trust proxy', 1);
});
afterAll(async () => {
  await mongoose.disconnect();
  if (repl) await repl.stop();
});

test('UTCID01: a verification request that does not exist is rejected', async () => {
  expectError(await verify('d'.repeat(64), '123456'), UNAVAILABLE, 400);
});

test('UTCID02: an incorrect code is rejected and counted as one failed attempt', async () => {
  const flow = await register();
  expectError(await verify(flow.challengeId, wrongFor(flow.code)), 'Mã xác minh chưa đúng.', 400);
  expect((await verifications.challenge(flow.challengeId)).attempts).toBe('1');
  expect(await UserModel.exists({ email: flow.email })).toBeNull();
});

test('UTCID03: an expired code is rejected', async () => {
  const flow = await register();
  await verifications.expire(flow.challengeId);
  expectError(await verify(flow.challengeId, flow.code), UNAVAILABLE, 400);
  expect(await UserModel.exists({ email: flow.email })).toBeNull();
});

test('UTCID04: the correct code of a new registration creates a verified account without an organization', async () => {
  const flow = await register();
  const response = await verify(flow.challengeId, flow.code);
  expect(response.status).toBe(200);
  expect(response.body.data.user).toMatchObject({ email: flow.email, emailVerified: true, orgId: null });
  expect(response.body.data.accessToken).toEqual(expect.any(String));
  const user = await UserModel.findOne({ email: flow.email });
  expect(user.emailVerifiedAt).toBeInstanceOf(Date);
  expect(await MembershipModel.exists({ userId: user._id })).toBeNull();
  // The challenge is removed, so its code hash and the pending password hash are gone.
  expect(await verifications.challenge(flow.challengeId)).toEqual({});
});

test('UTCID05: the correct code verifies an existing unverified account', async () => {
  const email = `unverified-${++serial}@example.com`;
  const user = await UserModel.create({ name: 'Unverified', email, passwordHash: await bcrypt.hash(password, 4) });
  const login = await post('login', { email, password });
  expect(login.status).toBe(202);
  const response = await verify(login.body.data.challengeId, lastCode());
  expect(response.status).toBe(200);
  expect(response.body.data.user).toMatchObject({ id: user.id, emailVerified: true });
  expect((await UserModel.findById(user.id)).emailVerifiedAt).toBeInstanceOf(Date);
  expect(await UserModel.countDocuments({ email })).toBe(1);
  expect(await verifications.challenge(login.body.data.challengeId)).toEqual({});
});

test('UTCID06: a code that was already used is rejected', async () => {
  const flow = await register();
  expect((await verify(flow.challengeId, flow.code)).status).toBe(200);
  expectError(await verify(flow.challengeId, flow.code), UNAVAILABLE, 400);
  expect(await UserModel.countDocuments({ email: flow.email })).toBe(1);
});

test('UTCID07: after five incorrect attempts even the correct code is refused', async () => {
  const flow = await register();
  const wrong = wrongFor(flow.code);
  for (let i = 1; i <= 4; i++) expect((await verify(flow.challengeId, wrong)).status).toBe(400);
  expectError(
    await verify(flow.challengeId, wrong),
    'Đã nhập sai mã quá nhiều lần. Vui lòng yêu cầu mã mới.',
    429,
  );
  expectError(
    await verify(flow.challengeId, flow.code),
    'Đã nhập sai mã quá nhiều lần. Vui lòng yêu cầu mã mới.',
    429,
  );
  expect(await UserModel.exists({ email: flow.email })).toBeNull();
});

test('UTCID08: a new registration is verified without an account type and goes on to onboarding to choose one', async () => {
  const flow = await register({ accountType: 'personal' });
  const response = await verify(flow.challengeId, flow.code);
  expect(response.status).toBe(200);
  expect(response.body.data.user).toMatchObject({ accountType: null, hasCompletedOnboarding: false, role: 'user', orgId: null });
  const user = await UserModel.findOne({ email: flow.email });
  expect(user).toMatchObject({ accountType: null, hasCompletedOnboarding: false });
  expect(await MembershipModel.exists({ userId: user._id })).toBeNull();
});
