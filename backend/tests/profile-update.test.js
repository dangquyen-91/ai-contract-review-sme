// Unit test cases for ACC-02 updateProfile (UTCID01–UTCID07 in the test-case sheet).
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'profile-update-test-access';
process.env.JWT_REFRESH_SECRET = 'profile-update-test-refresh';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.GEMINI_API_KEY = '';
const mongoose = require('mongoose');
const request = require('supertest');
const { UserModel } = require('../dist/models/user.model');
const { useProfileApp, auth, expectError } = require('./helpers/profileApp');

const context = useProfileApp('profile-update');
const { user } = context;
const update = (account, body) =>
  request(context.app).patch('/api/v1/profile').set('Authorization', auth(account)).send(body);

test('UTCID01: name and phone are saved with surrounding spaces removed', async () => {
  const account = await user();
  const other = await user();
  const response = await update(account, { name: ' New name ', phone: '+84 901234567' });
  expect(response.status).toBe(200);
  expect(response.body.data.user).toMatchObject({ name: 'New name', phone: '+84 901234567', orgId: null });
  expect((await UserModel.findById(other.id)).name).toBe('Profile user');
});

test.each([
  ['UTCID02', 'email', { email: 'other@example.com' }],
  ['UTCID03', 'platformRole', { platformRole: 'administrator' }],
  ['UTCID04', 'orgId', { orgId: new mongoose.Types.ObjectId().toString() }],
  ['UTCID05', 'isActive', { isActive: false }],
])('%s: the field %s cannot be changed', async (_id, field, extra) => {
  const account = await user();
  expectError(
    await update(account, { name: 'Hacked', phone: '', ...extra }),
    `Trường không được hỗ trợ: ${field}.`,
    400,
  );
  const saved = await UserModel.findById(account.id);
  expect(saved).toMatchObject({ name: 'Profile user', email: account.email, isActive: true });
  expect(saved.platformRole).toBeUndefined();
});

test('UTCID06: a blank name is rejected', async () => {
  const account = await user();
  expectError(await update(account, { name: ' ', phone: '' }), 'Họ tên cần ít nhất 2 ký tự.', 400);
});

test('UTCID07: an invalid phone number is rejected', async () => {
  const account = await user();
  expectError(
    await update(account, { name: 'Valid name', phone: '0-------' }),
    'Số điện thoại không hợp lệ.',
    400,
  );
  expect((await UserModel.findById(account.id)).name).toBe('Profile user');
});
