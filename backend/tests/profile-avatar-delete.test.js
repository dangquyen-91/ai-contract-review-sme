// Unit test cases for ACC-05 deleteProfileAvatar (UTCID01–UTCID03 in the test-case sheet).
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'profile-avatar-delete-test-access';
process.env.JWT_REFRESH_SECRET = 'profile-avatar-delete-test-refresh';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.GEMINI_API_KEY = '';
jest.mock('../dist/config/cloudinary', () => require('./helpers/cloudinaryDouble')());
const request = require('supertest');
const { UserModel } = require('../dist/models/user.model');
const { cloudinary } = require('../dist/config/cloudinary');
const { useProfileApp, auth, expectError } = require('./helpers/profileApp');

const context = useProfileApp('profile-avatar-delete');
const { user } = context;
const remove = (account) => {
  const call = request(context.app).delete('/api/v1/profile/avatar');
  return account ? call.set('Authorization', auth(account)) : call;
};
const withAvatar = (name) =>
  user({
    avatarUrl: `https://res.cloudinary.com/test/${name}.webp`,
    avatarPublicId: `lawscan/avatars/${name}`,
  });
async function expectUntouched(account, name) {
  const saved = await UserModel.findById(account.id).select('+avatarPublicId');
  expect(saved.avatarUrl).toBe(`https://res.cloudinary.com/test/${name}.webp`);
  expect(saved.avatarPublicId).toBe(`lawscan/avatars/${name}`);
}

test('UTCID01: the avatar is removed from the profile and from Cloudinary', async () => {
  const account = await withAvatar('mine');
  const response = await remove(account);
  expect(response.status).toBe(200);
  expect(response.body.data.user.avatarUrl).toBeNull();
  expect(cloudinary.uploader.destroy).toHaveBeenCalledWith('lawscan/avatars/mine', expect.any(Object));
  const saved = await UserModel.findById(account.id).select('+avatarPublicId');
  expect(saved.avatarPublicId).toBeUndefined();
});

test('UTCID02: deleting without an avatar succeeds and leaves Cloudinary and other accounts alone', async () => {
  const other = await withAvatar('other-1');
  const account = await user();
  const response = await remove(account);
  expect(response.status).toBe(200);
  expect(response.body.data.user.avatarUrl).toBeNull();
  expect(cloudinary.uploader.destroy).not.toHaveBeenCalled();
  await expectUntouched(other, 'other-1');
});

test('UTCID03: a request without a token is rejected and changes nothing', async () => {
  const other = await withAvatar('other-2');
  expectError(await remove(null), 'Vui lòng đăng nhập để tiếp tục.', 401);
  expect(cloudinary.uploader.destroy).not.toHaveBeenCalled();
  await expectUntouched(other, 'other-2');
});
