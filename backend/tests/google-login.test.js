// Unit test cases for AUTH-05 googleLogin (UTCID01–UTCID11 in the test-case sheet).
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'google-login-test-access';
process.env.JWT_REFRESH_SECRET = 'google-login-test-refresh';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com';
process.env.GEMINI_API_KEY = '';
jest.mock('google-auth-library', () => ({
  OAuth2Client: jest.fn(() => ({ verifyIdToken: jest.fn() })),
}));
const { OAuth2Client } = require('google-auth-library');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const { createApp } = require('../dist/app');
const { logger } = require('../dist/config/logger');
logger.silent = true;
const { UserModel } = require('../dist/models/user.model');
const { seedDefaultRoles } = require('../dist/services/identity/role.service');
const { createAccount } = require('./helpers/accounts');

let repl, app, verifyToken, serial = 0;
const nonce = 'a'.repeat(64);
const INVALID = 'Không xác thực được tài khoản Google. Hãy tải lại trang và đăng nhập lại.';
const signIn = (extra = {}) =>
  request(app).post('/api/v1/auth/google').send({ credential: 'signed-token', nonce, ...extra });
/** The verified Google token returns this payload. */
function googleSays(extra = {}) {
  const payload = { sub: `google-${++serial}`, email: 'newuser@gmail.com', name: 'Google User', email_verified: true, nonce, ...extra };
  verifyToken.mockResolvedValue({ getPayload: () => payload });
  return payload;
}
const emailFor = () => `user-${++serial}@gmail.com`;
const userOf = (email) => UserModel.findOne({ email }).select('+googleSubject');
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
  verifyToken = OAuth2Client.mock.results[0].value.verifyIdToken;
});
afterAll(async () => {
  await mongoose.disconnect();
  if (repl) await repl.stop();
});

test('UTCID01: a new Google user gets a verified account and is signed in', async () => {
  const payload = googleSays();
  const response = await signIn();
  expect(response.status).toBe(200);
  expect(response.body.data.user).toMatchObject({ email: 'newuser@gmail.com', emailVerified: true, orgId: null });
  expect(response.body.data.accessToken).toEqual(expect.any(String));
  const user = await userOf('newuser@gmail.com');
  expect(user).toMatchObject({ googleSubject: payload.sub, hasPassword: false });
});

test('UTCID02: an account already linked to this Google account signs in', async () => {
  const email = emailFor();
  const linked = await createAccount({ email, googleSubject: `linked-${serial}` });
  googleSays({ sub: `linked-${serial}`, email });
  const response = await signIn();
  expect(response.status).toBe(200);
  expect(response.body.data.user.id).toBe(linked.id);
  expect(await UserModel.countDocuments({ email })).toBe(1);
});

test('UTCID03: a verified email/password account is linked to Google and signed in', async () => {
  const email = emailFor();
  const existing = await createAccount({ email, passwordHash: await bcrypt.hash('Password12345!', 4) });
  const payload = googleSays({ email });
  const response = await signIn();
  expect(response.status).toBe(200);
  expect(response.body.data.user.id).toBe(existing.id);
  expect(await userOf(email)).toMatchObject({ googleSubject: payload.sub, hasPassword: true });
});

test('UTCID04: an invalid or expired Google token is rejected', async () => {
  verifyToken.mockRejectedValue(new Error('Token used too late'));
  expectError(await signIn(), INVALID, 401);
});

test('UTCID05: a token whose nonce does not match the sign-in request is rejected', async () => {
  googleSays({ email: emailFor(), nonce: 'b'.repeat(64) });
  expectError(await signIn(), INVALID, 401);
});

test('UTCID06: a Google email that is not verified is rejected', async () => {
  const email = emailFor();
  googleSays({ email, email_verified: false });
  expectError(await signIn(), INVALID, 401);
  expect(await userOf(email)).toBeNull();
});

test('UTCID07: a non-Gmail address without a Workspace domain must use email and password', async () => {
  googleSays({ email: 'user@company.vn' });
  expectError(
    await signIn(),
    'Email này cần xác minh bằng cách đăng nhập hoặc đăng ký với mật khẩu bên dưới.',
    403,
  );
  expect(await userOf('user@company.vn')).toBeNull();
});

test('UTCID08: an unverified account with the same email must verify with its password first', async () => {
  const email = emailFor();
  await UserModel.create({ name: 'Unverified', email, passwordHash: 'unused' });
  googleSays({ email });
  expectError(
    await signIn(),
    'Email đã có tài khoản chưa xác minh. Hãy đăng nhập bằng mật khẩu bên dưới và xác minh OTP trước.',
    409,
  );
  expect((await userOf(email)).googleSubject).toBeUndefined();
});

test('UTCID09: a disabled account with the same email is rejected', async () => {
  const email = emailFor();
  await createAccount({ email, isActive: false });
  googleSays({ email });
  expectError(await signIn(), 'Email hoặc mật khẩu không đúng.', 401);
  expect((await userOf(email)).googleSubject).toBeUndefined();
});

test('UTCID10: an email linked to another Google account is rejected', async () => {
  const email = emailFor();
  await createAccount({ email, googleSubject: 'other-google-account' });
  googleSays({ email });
  expectError(await signIn(), 'Email này đã liên kết với một tài khoản Google khác.', 409);
  expect((await userOf(email)).googleSubject).toBe('other-google-account');
});

test('UTCID11: a linked Google account whose email changed is rejected', async () => {
  const email = emailFor();
  await createAccount({ email, googleSubject: `changed-${serial}` });
  googleSays({ sub: `changed-${serial}`, email: emailFor() });
  expectError(await signIn(), 'Email Google đã thay đổi. Hãy đăng nhập bằng email cũ của bạn.', 409);
});
