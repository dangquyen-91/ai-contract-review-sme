// Unit test cases for AUTH-03 resendEmailVerification (UTCID01–UTCID06 in the test-case sheet).
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'resend-test-access';
process.env.JWT_REFRESH_SECRET = 'resend-test-refresh';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.GEMINI_API_KEY = '';
jest.mock('../dist/services/email/email.service', () => ({
  ensureEmailConfigured: jest.fn(),
  sendEmail: jest.fn().mockResolvedValue(undefined),
}));
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const request = require('supertest');
const { createHash } = require('crypto');
const { createApp } = require('../dist/app');
const { logger } = require('../dist/config/logger');
logger.silent = true;
const { AppError } = require('../dist/errors/AppError');
const { UserModel } = require('../dist/models/user.model');
const { seedDefaultRoles } = require('../dist/services/identity/role.service');
const { sendEmail } = require('../dist/services/email/email.service');
const { getRedis } = require('../dist/config/redis');
const verifications = require('./helpers/otpStore').otpStore('email-verification');

let repl, app, serial = 0, ip = 0;
const password = 'ResendTest123!';
const COOLDOWN = 'Vui lòng đợi 60 giây trước khi yêu cầu mã mới.';
const lastCode = () => sendEmail.mock.calls.at(-1)[0].text.match(/\b\d{6}\b/)[0];
const wrongFor = (code) => (code === '999999' ? '000000' : '999999');
const post = (path, body) =>
  request(app).post(`/api/v1/auth/${path}`).set('X-Forwarded-For', `198.51.100.${++ip}`).send(body);
async function register(extra = {}) {
  const email = `resend-${++serial}@example.com`;
  const response = await post('register', { name: 'Resend user', email, password, ...extra });
  expect(response.status).toBe(202);
  return { email, challengeId: response.body.data.challengeId, code: lastCode() };
}
const resend = (flow) => post('resend-verification', { challengeId: flow.challengeId });
const verify = (flow, code) => post('verify-email', { challengeId: flow.challengeId, code });
/** Moves the clock so that `elapsedMs` have passed since the last code was sent. */
async function afterLastSend(flow, elapsedMs) {
  const key = `email-verification:cooldown:${createHash('sha256').update(flow.email).digest('hex')}`;
  const remaining = await getRedis().pttl(key);
  const realNow = Date.now.bind(Date);
  const shift = remaining - (60_000 - elapsedMs);
  jest.spyOn(Date, 'now').mockImplementation(() => realNow() + shift);
}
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
afterEach(() => jest.restoreAllMocks());
afterAll(async () => {
  await mongoose.disconnect();
  if (repl) await repl.stop();
});

test('UTCID01: a verification request that does not exist is rejected', async () => {
  expectError(
    await resend({ challengeId: 'e'.repeat(64) }),
    'Yêu cầu xác minh không còn hiệu lực. Vui lòng bắt đầu lại.',
    400,
  );
  expect(sendEmail).not.toHaveBeenCalled();
});

test('UTCID02: resending 59 seconds after the last code is refused', async () => {
  const flow = await register();
  await afterLastSend(flow, 59_000);
  const sent = sendEmail.mock.calls.length;
  expectError(await resend(flow), COOLDOWN, 429);
  expect(sendEmail.mock.calls).toHaveLength(sent);
});

test('UTCID03: resending exactly 60 seconds after the last code sends a new code', async () => {
  const flow = await register();
  expect((await verify(flow, wrongFor(flow.code))).status).toBe(400);
  await afterLastSend(flow, 60_000);
  const response = await resend(flow);
  expect(response.status).toBe(202);
  const code = lastCode();
  const stored = await verifications.challenge(flow.challengeId);
  expect(stored.attempts).toBe('0');
  expect(Number(stored.expiresAt) - Date.now()).toBeGreaterThan(9 * 60_000);
  expect(Number(stored.expiresAt) - Date.now()).toBeLessThanOrEqual(10 * 60_000);
  jest.restoreAllMocks();
  if (code !== flow.code) expect((await verify(flow, flow.code)).status).toBe(400);
  expect((await verify(flow, code)).status).toBe(200);
});

test('UTCID04: the sixth code within one hour is refused', async () => {
  const flow = await register();
  await verifications.skipCooldown(flow.email);
  await verifications.setSendCount(flow.email, 5);
  const sent = sendEmail.mock.calls.length;
  expectError(await resend(flow), 'Đã hết lượt gửi mã. Vui lòng thử lại sau một giờ.', 429);
  expect(sendEmail.mock.calls).toHaveLength(sent);
});

test('UTCID05: resending after the cooldown and under the hourly limit sends a new code', async () => {
  const flow = await register();
  await afterLastSend(flow, 5 * 60_000);
  const response = await resend(flow);
  expect(response.status).toBe(202);
  expect(response.body.data).toMatchObject({ challengeId: flow.challengeId, resendAfterSeconds: 60 });
  jest.restoreAllMocks();
  expect((await verify(flow, lastCode())).status).toBe(200);
});

test('UTCID06: a failed email returns the delivery error and the new code cannot be used', async () => {
  const flow = await register();
  await verifications.skipCooldown(flow.email);
  sendEmail.mockRejectedValueOnce(new AppError('Không gửi được email. Vui lòng thử lại.', 502));
  expectError(await resend(flow), 'Không gửi được email. Vui lòng thử lại.', 502);
  expect((await verify(flow, lastCode())).status).toBe(400);
  expect(await UserModel.exists({ email: flow.email })).toBeNull();
});
