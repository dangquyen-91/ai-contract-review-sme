// Unit test cases for ACC-03 changePassword (UTCID01–UTCID06 in the test-case sheet).
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'profile-password-test-access';
process.env.JWT_REFRESH_SECRET = 'profile-password-test-refresh';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.GEMINI_API_KEY = '';
const mongoose = require('mongoose');
const request = require('supertest');
const { useProfileApp, auth, expectError, currentPassword } = require('./helpers/profileApp');

const context = useProfileApp('profile-password');
const { user } = context;
const newPassword = 'ReplacementPassword456!';
const change = (account, body) =>
  request(context.app).post('/api/v1/profile/password').set('Authorization', auth(account)).send(body);
const login = (email, password) =>
  request(context.app).post('/api/v1/auth/login').send({ email, password });

test('UTCID01: the password is changed and old sessions are signed out', async () => {
  const account = await user();
  const response = await change(account, { currentPassword, newPassword });
  expect(response.status).toBe(200);
  expect(response.body.data).toEqual({ changed: true });
  const profile = await request(context.app).get('/api/v1/profile').set('Authorization', auth(account));
  expect(profile.status).toBe(401);
  const refreshed = await request(context.app)
    .post('/api/v1/auth/refresh')
    .send({ refreshToken: account.testSession.refreshToken });
  expect(refreshed.status).toBe(401);
  expect((await login(account.email, currentPassword)).status).toBe(401);
  expect((await login(account.email, newPassword)).status).toBe(200);
});

test('UTCID02: a wrong current password is rejected', async () => {
  const account = await user();
  expectError(
    await change(account, { currentPassword: 'wrong', newPassword }),
    'Mật khẩu hiện tại chưa đúng.',
    400,
  );
});

test('UTCID03: a new password equal to the current one is rejected', async () => {
  const account = await user();
  expectError(
    await change(account, { currentPassword, newPassword: currentPassword }),
    'Mật khẩu mới phải khác mật khẩu hiện tại.',
    400,
  );
});

test('UTCID04: a new password of 5 characters is rejected', async () => {
  const account = await user();
  expectError(
    await change(account, { currentPassword, newPassword: 'short' }),
    'Mật khẩu cần ít nhất 12 ký tự.',
    400,
  );
});

test('UTCID05: a Google-only account must verify its email to set a password', async () => {
  const account = await user({ googleSubject: 'password-google-only', hasPassword: false });
  expectError(
    await change(account, { currentPassword, newPassword }),
    'Hãy xác minh email để thiết lập mật khẩu.',
    400,
  );
});

test('UTCID06: an internal account changes the password given by the Owner', async () => {
  const account = await user({ managedByOrgId: new mongoose.Types.ObjectId() });
  const before = await login(account.email, currentPassword);
  expect(before.status).toBe(200);
  expect(before.body.data.user.managed).toBe(true);
  const response = await change(account, { currentPassword, newPassword });
  expect(response.status).toBe(200);
  const after = await login(account.email, newPassword);
  expect(after.status).toBe(200);
  expect((await login(account.email, currentPassword)).status).toBe(401);
});
