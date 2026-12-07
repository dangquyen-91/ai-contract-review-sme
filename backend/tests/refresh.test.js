// Unit test cases for AUTH-06 refresh (UTCID01–UTCID13 in the test-case sheet).
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'refresh-test-access';
process.env.JWT_REFRESH_SECRET = 'refresh-test-refresh';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { createApp } = require('../dist/app');
const { logger } = require('../dist/config/logger');
logger.silent = true;
const { UserModel } = require('../dist/models/user.model');
const { seedDefaultRoles } = require('../dist/services/identity/role.service');
const { createAccount } = require('./helpers/accounts');
const { OrganizationModel } = require('../dist/models/organization.model');

let repl, app, sequence = 0, ip = 0;
const refresh = (refreshToken) =>
  request(app)
    .post('/api/v1/auth/refresh')
    .set('X-Forwarded-For', `198.51.100.${++ip}`)
    .send({ refreshToken });
const account = (extra = {}) =>
  createAccount({ name: 'Refresh user', email: `refresh-${++sequence}@example.com`, ...extra });
const expectRejected = (response, message) => {
  expect(response.status).toBe(401);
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

test('UTCID01: a valid refresh token returns new access and refresh tokens', async () => {
  const user = await account();
  const response = await refresh(user.testSession.refreshToken);
  expect(response.status).toBe(200);
  expect(response.body.data.accessToken).toEqual(expect.any(String));
  expect(response.body.data.refreshToken).toEqual(expect.any(String));
  expect(response.body.data.user.email).toBe(user.email);
});

test('UTCID02: a malformed token is rejected', async () => {
  expectRejected(await refresh('not-a-jwt'), 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
});

test('UTCID03: an expired token is rejected', async () => {
  const user = await account();
  const expired = jwt.sign({ sub: user.id, authVersion: 0 }, process.env.JWT_REFRESH_SECRET, { expiresIn: -10 });
  expectRejected(await refresh(expired), 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
});

test('UTCID04: a token signed with another secret is rejected', async () => {
  const user = await account();
  const forged = jwt.sign({ sub: user.id, authVersion: 0 }, 'attacker-secret');
  expectRejected(await refresh(forged), 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
});

test('UTCID05: a token of a deleted account is rejected', async () => {
  const user = await account();
  await UserModel.deleteOne({ _id: user._id });
  expectRejected(await refresh(user.testSession.refreshToken), 'Phiên đăng nhập không còn hiệu lực. Vui lòng đăng nhập lại.');
});

test('UTCID06: a token of a disabled account is rejected', async () => {
  const user = await account();
  await UserModel.updateOne({ _id: user._id }, { $set: { isActive: false } });
  expectRejected(await refresh(user.testSession.refreshToken), 'Phiên đăng nhập không còn hiệu lực. Vui lòng đăng nhập lại.');
});

test('UTCID07: a token issued before a password change is rejected', async () => {
  const user = await account();
  await UserModel.updateOne({ _id: user._id }, { $inc: { authVersion: 1 } });
  expectRejected(await refresh(user.testSession.refreshToken), 'Phiên đăng nhập không còn hiệu lực. Vui lòng đăng nhập lại.');
});

test('UTCID08: an account whose email is not verified must sign in again', async () => {
  const user = await account();
  await UserModel.updateOne({ _id: user._id }, { $unset: { emailVerifiedAt: 1 } });
  expectRejected(await refresh(user.testSession.refreshToken), 'Vui lòng đăng nhập lại để xác minh email.');
});

test('UTCID09: an empty refresh token fails validation', async () => {
  const response = await refresh('');
  expect(response.status).toBe(400);
});

/** A pending Staff invitation to a new organization, stored directly. */
async function invitationFor(email) {
  const { createHash, randomBytes } = require('crypto');
  const { OrganizationModel } = require('../dist/models/organization.model');
  const { OrganizationInvitationModel } = require('../dist/models/organizationInvitation.model');
  const organization = await OrganizationModel.create({ name: 'Công ty mời' });
  const token = randomBytes(32).toString('hex');
  await OrganizationInvitationModel.create({
    orgId: organization._id, invitedBy: new mongoose.Types.ObjectId(), email, role: 'staff',
    tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() + 86400000),
  });
  return token;
}
const refreshWith = (refreshToken, invitationToken) =>
  request(app).post('/api/v1/auth/refresh').set('X-Forwarded-For', `198.51.100.${++ip}`).send({ refreshToken, invitationToken });

test('UTCID10: a refresh that carries a pending invitation keeps the account outside the organization', async () => {
  const user = await account();
  const response = await refreshWith(user.testSession.refreshToken, await invitationFor(user.email));
  expect(response.status).toBe(200);
  expect(response.body.data.user).toMatchObject({ email: user.email, orgId: null });
  expect(jwt.verify(response.body.data.refreshToken, process.env.JWT_REFRESH_SECRET).remember).toBe(true);
  const { MembershipModel } = require('../dist/models/membership.model');
  expect(await MembershipModel.exists({ userId: user._id })).toBeNull();
});

test('UTCID11: an invitation sent to another email is rejected on refresh', async () => {
  const user = await account();
  const response = await refreshWith(user.testSession.refreshToken, await invitationFor('someone-else@example.com'));
  expect(response.status).toBe(403);
  expect(response.body.error.message).toBe('Vui lòng đăng nhập bằng email đã nhận lời mời.');
});

async function ownerAccount() {
  const company = await OrganizationModel.create({ name: 'Công ty Làm Mới' });
  return Object.assign(await account({ role: 'owner', orgId: company._id }), { company });
}

test('UTCID12: an Owner gets the organization session; a workspace field in the request is ignored', async () => {
  const owner = await ownerAccount();
  const response = await request(app)
    .post('/api/v1/auth/refresh')
    .set('X-Forwarded-For', `198.51.100.${++ip}`)
    .send({ refreshToken: owner.testSession.refreshToken, workspace: 'personal' });
  expect(response.status).toBe(200);
  expect(response.body.data.user).toMatchObject({ role: 'owner', orgId: owner.company.id });
  expect(response.body.data.user.workspace).toBeUndefined();
});

test('UTCID13: an older token of an Owner that names the personal workspace still opens the organization', async () => {
  const owner = await ownerAccount();
  const old = jwt.sign({ sub: owner.id, authVersion: 0, workspace: 'personal' }, process.env.JWT_REFRESH_SECRET, { expiresIn: '1h' });
  const response = await refresh(old);
  expect(response.status).toBe(200);
  expect(response.body.data.user).toMatchObject({ role: 'owner' });
  expect(response.body.data.user.workspace).toBeUndefined();
  expect(jwt.decode(response.body.data.accessToken)).toMatchObject({ role: 'owner' });
  expect(jwt.decode(response.body.data.accessToken).workspace).toBeUndefined();
});
