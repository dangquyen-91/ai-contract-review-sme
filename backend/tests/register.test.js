// Unit test cases for AUTH-01 register (UTCID01–UTCID06 in the test-case sheet).
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'register-test-access';
process.env.JWT_REFRESH_SECRET = 'register-test-refresh';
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
const { AppError } = require('../dist/errors/AppError');
const { UserModel } = require('../dist/models/user.model');
const { seedDefaultRoles } = require('../dist/services/identity/role.service');
const { sendEmail } = require('../dist/services/email/email.service');
const { createAccount } = require('./helpers/accounts');
const { decryptField } = require('../dist/utils/fieldEncryption');
const verifications = require('./helpers/otpStore').otpStore('email-verification');

let repl, app, ip = 0;
const password = 'RegisterTest123!';
const register = (body) =>
  request(app)
    .post('/api/v1/auth/register')
    .set('X-Forwarded-For', `198.51.100.${++ip}`)
    .send({ name: 'Nguyen Van An', password, ...body });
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

test('UTCID01: a new email with a valid password starts email verification', async () => {
  const response = await register({ email: 'new@example.com' });
  expect(response.status).toBe(202);
  expect(response.body.data).toMatchObject({
    verificationRequired: true,
    email: 'new@example.com',
    resendAfterSeconds: 60,
  });
  expect(response.body.data.challengeId).toMatch(/^[a-f0-9]{64}$/);
  expect(response.body.data.accessToken).toBeUndefined();
  expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: 'new@example.com' }));
  expect(await UserModel.exists({ email: 'new@example.com' })).toBeNull();
});

test('UTCID02: an email that is already registered is rejected', async () => {
  await createAccount({ email: 'existing@example.com' });
  expectError(
    await register({ email: 'existing@example.com' }),
    'Email này đã được đăng ký. Vui lòng đăng nhập.',
    409,
  );
  expect(sendEmail).not.toHaveBeenCalled();
});

test('UTCID03: an email with an invalid format is rejected', async () => {
  expectError(await register({ email: 'invalid-email' }), 'Email chưa đúng định dạng.', 400);
  expect(sendEmail).not.toHaveBeenCalled();
});

test('UTCID04: a password of 11 characters is rejected', async () => {
  expectError(
    await register({ email: 'short-password@example.com', password: 'Abcdef12345' }),
    'Mật khẩu cần ít nhất 12 ký tự.',
    400,
  );
  expect(await UserModel.exists({ email: 'short-password@example.com' })).toBeNull();
});

test('UTCID05: a failed verification email returns the delivery error', async () => {
  sendEmail.mockRejectedValueOnce(new AppError('Không gửi được email. Vui lòng thử lại.', 502));
  expectError(
    await register({ email: 'mail-down@example.com' }),
    'Không gửi được email. Vui lòng thử lại.',
    502,
  );
  expect(await UserModel.exists({ email: 'mail-down@example.com' })).toBeNull();
});

test('UTCID06: an account type sent with the registration is ignored; the type is chosen at onboarding', async () => {
  const response = await register({ email: 'business-type@example.com', accountType: 'organization' });
  expect(response.status).toBe(202);
  const stored = await verifications.challenge(response.body.data.challengeId);
  expect(JSON.parse(decryptField(stored.data))).not.toHaveProperty('accountType');
  expect(await UserModel.exists({ email: 'business-type@example.com' })).toBeNull();
});
