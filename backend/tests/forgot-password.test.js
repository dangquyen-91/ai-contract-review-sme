// Unit test cases for AUTH-07 requestPasswordReset (UTCID01–UTCID08 in the test-case sheet).
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'forgot-password-test-access';
process.env.JWT_REFRESH_SECRET = 'forgot-password-test-refresh';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.GEMINI_API_KEY = '';
jest.mock('../dist/services/email/email.service', () => ({
  ensureEmailConfigured: jest.fn(),
  sendEmail: jest.fn().mockResolvedValue(undefined),
}));
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const request = require('supertest');
const { createApp } = require('../dist/app');
const { logger } = require('../dist/config/logger');
logger.silent = true;
const { UserModel } = require('../dist/models/user.model');
const { seedDefaultRoles } = require('../dist/services/identity/role.service');
const { sendEmail } = require('../dist/services/email/email.service');
const { createAccount } = require('./helpers/accounts');
const resets = require('./helpers/otpStore').otpStore('password-reset');

let repl, app, serial = 0, ip = 0;
const GENERIC = 'Nếu email thuộc tài khoản đang hoạt động, bạn sẽ nhận được mã đặt lại mật khẩu.';
const post = (path, body) =>
  request(app).post(`/api/v1/auth/${path}`).set('X-Forwarded-For', `198.51.100.${++ip}`).send(body);
const forgot = (email) => post('forgot-password', { email });
const account = (extra = {}) => createAccount({ name: 'Reset user', email: `forgot-${++serial}@example.com`, ...extra });
const settle = () => new Promise((resolve) => setImmediate(resolve));
function expectGeneric(response) {
  expect(response.status).toBe(202);
  expect(response.body.data).toMatchObject({ message: GENERIC, resendAfterSeconds: 60 });
  expect(response.body.data.challengeId).toMatch(/^[a-f0-9]{64}$/);
  const minutes = (new Date(response.body.data.expiresAt).getTime() - Date.now()) / 60_000;
  expect(minutes).toBeGreaterThan(9);
  expect(minutes).toBeLessThanOrEqual(10);
  expect(response.body.data).not.toHaveProperty('code');
}
const expectError = (response, message, status) => {
  expect(response.status).toBe(status);
  expect(response.body.error.message).toBe(message);
};
const sentCode = () => sendEmail.mock.calls.at(-1)[0].text.match(/\b\d{6}\b/)[0];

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

test('UTCID01: an email without an account gets the generic answer and no email', async () => {
  expectGeneric(await forgot('nobody@example.com'));
  await settle();
  expect(sendEmail).not.toHaveBeenCalled();
});

test('UTCID02: an inactive account gets the generic answer and no email', async () => {
  const user = await account({ isActive: false });
  expectGeneric(await forgot(user.email));
  await settle();
  expect(sendEmail).not.toHaveBeenCalled();
});

test('UTCID03: an active verified account receives a 6-digit reset code by email', async () => {
  const user = await account();
  expectGeneric(await forgot(user.email));
  await settle();
  expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: user.email }));
  expect(sentCode()).toMatch(/^\d{6}$/);
});

test('UTCID04: an active account whose email is not verified also receives a code', async () => {
  const user = await account({ emailVerifiedAt: null });
  expectGeneric(await forgot(user.email));
  await settle();
  expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: user.email }));
});

test('UTCID05: a second request within 60 seconds is refused', async () => {
  const user = await account();
  expectGeneric(await forgot(user.email));
  expectError(await forgot(user.email), 'Vui lòng đợi 60 giây trước khi yêu cầu mã mới.', 429);
});

test('UTCID06: a sixth code within one hour is refused', async () => {
  const user = await account();
  await resets.setSendCount(user.email, 5);
  expectError(await forgot(user.email), 'Đã hết lượt gửi mã. Vui lòng thử lại sau một giờ.', 429);
  expect(sendEmail).not.toHaveBeenCalled();
});

test('UTCID07: when the email cannot be sent the answer stays generic and the code cannot be used', async () => {
  const user = await account();
  sendEmail.mockRejectedValueOnce(new Error('Email provider rejected request'));
  const response = await forgot(user.email);
  expectGeneric(response);
  await settle();
  const reset = await post('reset-password', {
    challengeId: response.body.data.challengeId,
    code: sentCode(),
    password: 'ReplacementPassword456!',
  });
  expectError(reset, 'Mã xác minh không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu mã mới.', 400);
});

test('UTCID08: an internal account address is sent to its Owner instead of receiving a code', async () => {
  const user = await account({ email: 'ke-toan@cong-ty-minh-tam.lawscan.local' });
  expectError(
    await forgot(user.email),
    'Đây là tài khoản nội bộ do tổ chức quản lý. Vui lòng liên hệ Owner của tổ chức để đặt lại mật khẩu.',
    400,
  );
  await settle();
  expect(sendEmail).not.toHaveBeenCalled();
});
