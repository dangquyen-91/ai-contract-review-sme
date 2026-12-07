// Unit test cases for AUTH-08 resetPassword (UTCID01–UTCID08 in the test-case sheet).
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'reset-password-test-access';
process.env.JWT_REFRESH_SECRET = 'reset-password-test-refresh';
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
const { seedDefaultRoles } = require('../dist/services/identity/role.service');
const { sendEmail } = require('../dist/services/email/email.service');
const { createAccount } = require('./helpers/accounts');
const resets = require('./helpers/otpStore').otpStore('password-reset');

let repl, app, serial = 0, ip = 0;
const oldPassword = 'OriginalPassword123!';
const newPassword = 'ReplacementPassword456!';
const INVALID = 'Mã xác minh không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu mã mới.';
const post = (path, body) =>
  request(app).post(`/api/v1/auth/${path}`).set('X-Forwarded-For', `198.51.100.${++ip}`).send(body);
const settle = () => new Promise((resolve) => setImmediate(resolve));
async function account(extra = {}) {
  return createAccount({
    name: 'Reset user',
    email: `reset-${++serial}@lawscan.vn`,
    passwordHash: await bcrypt.hash(oldPassword, 4),
    ...extra,
  });
}
/** Requests a code for `email`; `code` is the emailed code, or undefined when none was sent. */
async function requestCode(email) {
  const before = sendEmail.mock.calls.length;
  const response = await post('forgot-password', { email });
  expect(response.status).toBe(202);
  await settle();
  const mail = sendEmail.mock.calls.length > before ? sendEmail.mock.calls.at(-1)[0] : undefined;
  return { challengeId: response.body.data.challengeId, code: mail?.text.match(/\b\d{6}\b/)[0] };
}
const wrongFor = (code) => (code === '000000' ? '111111' : '000000');
const reset = (flow, code = flow.code, password = newPassword) =>
  post('reset-password', { challengeId: flow.challengeId, code, password });
const passwordIs = async (user, password) =>
  bcrypt.compare(password, (await UserModel.findById(user.id).select('+passwordHash')).passwordHash);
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

test('UTCID01: the correct code resets the password and signs out old sessions', async () => {
  const user = await account();
  const flow = await requestCode(user.email);
  const response = await reset(flow);
  expect(response.status).toBe(200);
  expect(response.body.data).toEqual({ reset: true });
  expect(await passwordIs(user, newPassword)).toBe(true);
  expect((await post('refresh', { refreshToken: user.testSession.refreshToken })).status).toBe(401);
  expect((await post('login', { email: user.email, password: oldPassword })).status).toBe(401);
  expect((await post('login', { email: user.email, password: newPassword })).status).toBe(200);
});

test('UTCID02: a wrong code is rejected', async () => {
  const user = await account();
  const flow = await requestCode(user.email);
  expectError(await reset(flow, wrongFor(flow.code)), INVALID, 400);
  expect(await passwordIs(user, oldPassword)).toBe(true);
});

test('UTCID03: an expired code is rejected', async () => {
  const user = await account();
  const flow = await requestCode(user.email);
  await resets.expire(flow.challengeId);
  expectError(await reset(flow), INVALID, 400);
  expect(await passwordIs(user, oldPassword)).toBe(true);
});

test('UTCID04: the fifth wrong code locks the reset', async () => {
  const user = await account();
  const flow = await requestCode(user.email);
  const wrong = wrongFor(flow.code);
  for (let i = 1; i <= 4; i++) expectError(await reset(flow, wrong), INVALID, 400);
  expectError(await reset(flow, wrong), 'Đã nhập sai mã quá nhiều lần. Vui lòng yêu cầu mã mới.', 429);
  expect(await passwordIs(user, oldPassword)).toBe(true);
});

test('UTCID05: a reset requested for an email without an active account cannot succeed', async () => {
  const flow = await requestCode('no-account@lawscan.vn');
  expect(flow.code).toBeUndefined();
  expectError(await reset(flow, '000000'), INVALID, 400);
});

test('UTCID06: an account disabled after the code was sent cannot reset its password', async () => {
  const user = await account();
  const flow = await requestCode(user.email);
  await UserModel.updateOne({ _id: user._id }, { $set: { isActive: false } });
  expectError(await reset(flow), INVALID, 400);
  expect(await passwordIs(user, oldPassword)).toBe(true);
});

test('UTCID07: a new password of 5 characters is rejected', async () => {
  const user = await account();
  const flow = await requestCode(user.email);
  expectError(await reset(flow, flow.code, 'short'), 'Mật khẩu cần ít nhất 12 ký tự.', 400);
  expect(await passwordIs(user, oldPassword)).toBe(true);
});

test('UTCID08: a new password of 74 bytes is rejected', async () => {
  const user = await account();
  const flow = await requestCode(user.email);
  expectError(await reset(flow, flow.code, 'é'.repeat(37)), 'Mật khẩu không được vượt quá 72 byte.', 400);
  expect(await passwordIs(user, oldPassword)).toBe(true);
});
