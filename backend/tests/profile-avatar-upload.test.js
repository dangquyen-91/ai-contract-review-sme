// Unit test cases for ACC-04 updateProfileAvatar (UTCID01–UTCID05 in the test-case sheet).
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'profile-avatar-test-access';
process.env.JWT_REFRESH_SECRET = 'profile-avatar-test-refresh';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.GEMINI_API_KEY = '';
jest.mock('../dist/config/cloudinary', () => require('./helpers/cloudinaryDouble')());
const request = require('supertest');
const { UserModel } = require('../dist/models/user.model');
const { cloudinary } = require('../dist/config/cloudinary');
const { useProfileApp, auth, expectError } = require('./helpers/profileApp');

const context = useProfileApp('profile-avatar');
const { user } = context;
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jhWQAAAAASUVORK5CYII=',
  'base64',
);
const upload = (account, buffer, contentType, filename = 'avatar.png') =>
  request(context.app)
    .post('/api/v1/profile/avatar')
    .set('Authorization', auth(account))
    .attach('avatar', buffer, { filename, contentType });
const avatarOf = async (account) => (await UserModel.findById(account.id)).avatarUrl;

test('UTCID01: a valid PNG becomes the avatar without exposing its storage ID', async () => {
  const account = await user();
  const response = await upload(account, png, 'image/png');
  expect(response.status).toBe(200);
  expect(response.body.data.user.avatarUrl).toMatch(/^https:\/\/res\.cloudinary\.com\//);
  expect(response.body.data.user).not.toHaveProperty('avatarPublicId');
  expect(cloudinary.uploader.destroy).not.toHaveBeenCalled();
});

test('UTCID02: replacing an avatar removes the old image from Cloudinary', async () => {
  const account = await user({
    avatarUrl: 'https://res.cloudinary.com/test/old.webp',
    avatarPublicId: 'lawscan/avatars/old',
  });
  const response = await upload(account, png, 'image/png');
  expect(response.status).toBe(200);
  expect(response.body.data.user.avatarUrl).toMatch(/^https:\/\/res\.cloudinary\.com\//);
  expect(response.body.data.user.avatarUrl).not.toBe('https://res.cloudinary.com/test/old.webp');
  expect(cloudinary.uploader.destroy).toHaveBeenCalledWith('lawscan/avatars/old', expect.any(Object));
});

test('UTCID03: a file of 2 MB + 1 byte is rejected', async () => {
  const account = await user();
  expectError(
    await upload(account, Buffer.alloc(2 * 1024 * 1024 + 1), 'image/png'),
    'Ảnh đại diện không được vượt quá 2 MB.',
    413,
  );
  expect(await avatarOf(account)).toBeUndefined();
});

test('UTCID04: an SVG file is rejected', async () => {
  const account = await user();
  expectError(
    await upload(account, Buffer.from('<svg></svg>'), 'image/svg+xml', 'avatar.svg'),
    'Chỉ chấp nhận ảnh JPG, PNG hoặc WebP.',
    400,
  );
  expect(await avatarOf(account)).toBeUndefined();
});

test('UTCID05: text sent as image/png is rejected', async () => {
  const account = await user();
  expectError(
    await upload(account, Buffer.from('<script>bad</script>'), 'image/png'),
    'Chỉ chấp nhận ảnh JPG, PNG hoặc WebP hợp lệ.',
    400,
  );
  expect(cloudinary.uploader.upload_stream).not.toHaveBeenCalled();
  expect(await avatarOf(account)).toBeUndefined();
});
