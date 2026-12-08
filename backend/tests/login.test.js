// Unit test cases for AUTH-04 login (UTCID01–UTCID10 in the test-case sheet).
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'login-test-access';
process.env.JWT_REFRESH_SECRET = 'login-test-refresh';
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
const jwt = require('jsonwebtoken');
const { createApp } = require('../dist/app');
const { logger } = require('../dist/config/logger');
logger.silent = true;
const { env } = require('../dist/config/env');
const { AppError } = require('../dist/errors/AppError');
const { UserModel } = require('../dist/models/user.model');
const { OrganizationModel } = require('../dist/models/organization.model');
const { seedDefaultRoles } = require('../dist/services/identity/role.service');
const { sendEmail } = require('../dist/services/email/email.service');
const { createAccount } = require('./helpers/accounts');

let repl, app, serial = 0, ip = 0;
const password = 'LoginTest123456!';
const WRONG_CREDENTIALS = 'Email hoặc mật khẩu không đúng.';
const login = (body) =>
  request(app)
    .post('/api/v1/auth/login')
    .set('X-Forwarded-For', `198.51.100.${++ip}`)
    .send({ password, ...body });
async function account(extra = {}) {
  return createAccount({
    name: 'Login user',
    email: `login-${++serial}@example.com`,
    passwordHash: await bcrypt.hash(password, 4),
    ...extra,
  });
}
async function unverified() {
  const email = `login-unverified-${++serial}@example.com`;
  await UserModel.create({ name: 'Unverified', email, passwordHash: await bcrypt.hash(password, 4) });
  return email;
}
/** Lifetime in seconds of a refresh token signed with the given `expiresIn`. */
const lifetimeOf = (expiresIn) => {
  const { iat, exp } = jwt.decode(jwt.sign({}, 'any', { expiresIn }));
  return exp - iat;
};
const refreshLifetime = (token) => {
  const { iat, exp } = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
  return exp - iat;
};
const expectError = (response, message, status) => {
  expect(response.status).toBe(status);
  expect(response.body.error.message).toBe(message);
  expect(response.body.data).toBeUndefined();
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

test('UTCID01: an email without an account is rejected', async () => {
  expectError(await login({ email: 'nobody@example.com' }), WRONG_CREDENTIALS, 401);
});

test('UTCID02: an inactive account is rejected', async () => {
  const user = await account({ isActive: false });
  expectError(await login({ email: user.email }), WRONG_CREDENTIALS, 401);
});

test('UTCID03: a wrong password is rejected', async () => {
  const user = await account();
  expectError(await login({ email: user.email, password: 'WrongPassword123!' }), WRONG_CREDENTIALS, 401);
});

test('UTCID04: an unverified account gets an email code instead of tokens', async () => {
  const email = await unverified();
  const response = await login({ email });
  expect(response.status).toBe(202);
  expect(response.body.data).toMatchObject({ verificationRequired: true, email });
  expect(response.body.data.accessToken).toBeUndefined();
  expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: email }));
});

test('UTCID05: an unverified account whose code email fails gets the delivery error', async () => {
  const email = await unverified();
  sendEmail.mockRejectedValueOnce(new AppError('Không gửi được email. Vui lòng thử lại.', 502));
  expectError(await login({ email }), 'Không gửi được email. Vui lòng thử lại.', 502);
});

test('UTCID06: a verified personal account receives tokens with the normal refresh lifetime', async () => {
  const user = await account();
  const response = await login({ email: user.email });
  expect(response.status).toBe(200);
  expect(response.body.data.user).toMatchObject({ id: user.id, role: 'user', orgId: null });
  expect(response.body.data.accessToken).toEqual(expect.any(String));
  expect(jwt.decode(response.body.data.refreshToken).remember).toBe(false);
  expect(refreshLifetime(response.body.data.refreshToken)).toBe(lifetimeOf(env.JWT_REFRESH_EXPIRES_IN));
});

test('UTCID07: remember login issues a refresh token with the remembered lifetime', async () => {
  const user = await account();
  const response = await login({ email: user.email, remember: true });
  expect(response.status).toBe(200);
  expect(jwt.decode(response.body.data.refreshToken).remember).toBe(true);
  expect(refreshLifetime(response.body.data.refreshToken)).toBe(
    lifetimeOf(env.JWT_REFRESH_REMEMBER_EXPIRES_IN),
  );
});

test('UTCID08: an invitation token that matches no pending invitation is rejected', async () => {
  const user = await account();
  expectError(
    await login({ email: user.email, invitationToken: 'f'.repeat(64) }),
    'Lời mời không hợp lệ, đã hết hạn, đã bị thu hồi hoặc đã được sử dụng.',
    400,
  );
});

test('UTCID09: a staff member receives the organization and the staff role', async () => {
  const organization = await OrganizationModel.create({ name: 'Login company' });
  const user = await account({ role: 'staff', orgId: organization._id });
  const response = await login({ email: user.email });
  expect(response.status).toBe(200);
  expect(response.body.data.user).toMatchObject({ role: 'staff', orgId: organization.id });
  expect(jwt.verify(response.body.data.accessToken, process.env.JWT_ACCESS_SECRET)).toMatchObject({
    role: 'staff',
    orgId: organization.id,
  });
});

test('UTCID10: a password of 73 bytes is rejected before it is checked', async () => {
  const user = await account();
  expectError(
    await login({ email: user.email, password: 'a'.repeat(73) }),
    'Mật khẩu không được vượt quá 72 byte.',
    400,
  );
});
