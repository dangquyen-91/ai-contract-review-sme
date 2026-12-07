// Unit test cases for ACC-01 getProfile (UTCID01–UTCID07 in the test-case sheet).
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'profile-get-test-access';
process.env.JWT_REFRESH_SECRET = 'profile-get-test-refresh';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.GEMINI_API_KEY = '';
const request = require('supertest');
const { UserModel } = require('../dist/models/user.model');
const { OrganizationModel } = require('../dist/models/organization.model');
const { useProfileApp, auth, expectError } = require('./helpers/profileApp');

const context = useProfileApp('profile-get');
const { user } = context;
const getProfile = (account, query = '') => {
  const call = request(context.app).get(`/api/v1/profile${query}`);
  return account ? call.set('Authorization', auth(account)) : call;
};

test('UTCID01: a personal account gets its own profile without secrets', async () => {
  const account = await user();
  const response = await getProfile(account);
  expect(response.status).toBe(200);
  expect(response.body.data.user).toMatchObject({
    id: account.id,
    email: account.email,
    hasPassword: true,
    orgId: null,
    phone: '',
  });
  expect(response.body.data.organization).toBeNull();
  for (const field of ['passwordHash', 'googleSubject', 'avatarPublicId', 'authVersion'])
    expect(response.body.data.user).not.toHaveProperty(field);
});

test('UTCID02: a staff member sees the organization name and the staff role', async () => {
  const organization = await OrganizationModel.create({ name: 'Profile company' });
  const account = await user({ role: 'staff', orgId: organization._id });
  const response = await getProfile(account);
  expect(response.status).toBe(200);
  expect(response.body.data.organization).toMatchObject({ id: organization.id, name: 'Profile company' });
  expect(response.body.data.user.role).toBe('staff');
});

test('UTCID03: a Google-only account shows no password and a linked Google account', async () => {
  const account = await user({ googleSubject: 'profile-google-only', hasPassword: false });
  const response = await getProfile(account);
  expect(response.status).toBe(200);
  expect(response.body.data.user).toMatchObject({ hasPassword: false, googleLinked: true });
});

test('UTCID04: a request without a token is rejected', async () => {
  expectError(await getProfile(null), 'Vui lòng đăng nhập để tiếp tục.', 401);
});

test('UTCID05: the userId of another account in the query is ignored', async () => {
  const account = await user();
  const other = await user();
  const response = await getProfile(account, `?userId=${other.id}`);
  expect(response.status).toBe(200);
  expect(response.body.data.user).toMatchObject({ id: account.id, email: account.email });
  expect(response.body.data.organization).toBeNull();
});

test('UTCID06: a token issued before the password was changed is rejected', async () => {
  const account = await user();
  await UserModel.updateOne({ _id: account._id }, { $inc: { authVersion: 1, permissionsVersion: 1 } });
  expectError(
    await getProfile(account),
    'Quyền của tài khoản vừa thay đổi. Vui lòng tải lại trang.',
    401,
  );
});

test('UTCID07: an old Google-linked account without a recorded password status shows hasPassword null', async () => {
  const account = await user({ googleSubject: 'profile-legacy-google' });
  const response = await getProfile(account);
  expect(response.status).toBe(200);
  expect(response.body.data.user).toMatchObject({ hasPassword: null, googleLinked: true });
});
