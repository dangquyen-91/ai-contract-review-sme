process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'invitation-tests-access';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.JWT_REFRESH_SECRET = 'invitation-tests-refresh';
process.env.MONGOMS_DOWNLOAD_DIR = require('path').join(
  __dirname,
  '../node_modules/.cache/mongodb-memory-server',
);

jest.mock('../dist/services/organization/invitationEmail.service', () => ({
  ensureInvitationEmailConfigured: jest.fn(),
  sendInvitationEmail: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../dist/services/email/email.service', () => ({
  ensureEmailConfigured: jest.fn(),
  sendEmail: jest.fn().mockResolvedValue(undefined),
}));
const { sendEmail } = require('../dist/services/email/email.service');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { createHash, randomBytes } = require('crypto');
const { createApp } = require('../dist/app');
const { UserModel } = require('../dist/models/user.model');
const { OrganizationModel } = require('../dist/models/organization.model');
const {
  OrganizationInvitationModel: Invitations,
} = require('../dist/models/organizationInvitation.model');
const { seedDefaultRoles } = require('../dist/services/identity/role.service');
const { sessionFor } = require('../dist/services/identity/auth.service');
const { MembershipModel } = require('../dist/models/membership.model');
const { sendInvitationEmail } = require('../dist/services/organization/invitationEmail.service');
const {
  seedPlans,
  activatePaidSubscription,
} = require('../dist/services/billing/subscription.service');
const {
  initializeSubscriptionModels,
  SubscriptionPeriodModel,
} = require('../dist/models/subscription.model');

let repl, app, org, owner, ownerToken;
let sequence = 0;
const newMemberEmail = 'new-member@example.com';
// Organization roles live in memberships; a user without one is a standalone personal account.
async function makeUser(role = 'user', orgId, email = `user${++sequence}@example.com`) {
  if (role === 'owner' && orgId && !(await SubscriptionPeriodModel.exists({ orgId }))) {
    await activatePaidSubscription({
      orgId: orgId.toString(),
      planCode: 'business_pro',
      amount: 999000,
      paymentReference: `test-invitations-${orgId}`,
      action: 'purchase',
    });
  }
  const user = await UserModel.create({
    name: 'Test user',
    email,
    passwordHash: 'unused',
    emailVerifiedAt: new Date(),
  });
  if (orgId)
    await MembershipModel.create({
      userId: user._id,
      orgId,
      role: role === 'owner' ? 'owner' : 'staff',
    });
  user.testToken = (await sessionFor(user)).accessToken;
  return user;
}
const bearer = (user) => `Bearer ${user.testToken}`;
const orgOf = async (userId) => (await MembershipModel.findOne({ userId }))?.orgId.toString();
async function invite(email = `invite${++sequence}@example.com`, role = 'staff') {
  const response = await request(app)
    .post(`/api/v1/organizations/${org.id}/invitations`)
    .set('Authorization', ownerToken)
    .send({ email, role });
  expect(response.status).toBe(201);
  return { token: sendInvitationEmail.mock.calls.at(-1)[0].token, email, data: response.body.data };
}
function accept(user, token) {
  return request(app)
    .post('/api/v1/invitations/accept')
    .set('Authorization', bearer(user))
    .send({ token });
}

// Inbox tests seed delivery records directly so they do not exhaust the owner's send limiter.
async function seedReceivedInvitation(email, role = 'staff') {
  const token = randomBytes(32).toString('hex');
  const invitation = await Invitations.create({
    orgId: org._id,
    email,
    role,
    invitedBy: owner._id,
    tokenHash: createHash('sha256').update(token).digest('hex'),
    expiresAt: new Date(Date.now() + 86400000),
  });
  return { token, data: { id: invitation.id } };
}

beforeAll(async () => {
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(repl.getUri());
  await seedDefaultRoles();
  await initializeSubscriptionModels();
  await seedPlans();
  await Promise.all([UserModel.init(), Invitations.init(), OrganizationModel.init()]);
  org = await OrganizationModel.create({ name: 'Test company' });
  owner = await makeUser('owner', org._id);
  ownerToken = bearer(owner);
  app = createApp();
});
afterAll(async () => {
  await mongoose.disconnect();
  if (repl) await repl.stop();
});

test('owner sends normalized email; registration, preview, acceptance and member listing work', async () => {
  const invitation = await invite(newMemberEmail.toUpperCase(), 'staff');
  expect(sendInvitationEmail.mock.calls.at(-1)[0].email).toBe(newMemberEmail);
  expect(JSON.stringify(invitation.data)).not.toContain(invitation.token);
  const stored = await Invitations.findById(invitation.data.id).select('+tokenHash');
  expect(stored.tokenHash).toBe(createHash('sha256').update(invitation.token).digest('hex'));
  const preview = await request(app)
    .post('/api/v1/invitations/preview')
    .send({ token: invitation.token });
  expect(preview.status).toBe(200);
  expect(preview.body.data.organizationName).toBe(org.name);
  let signup = await request(app).post('/api/v1/auth/register').send({
    name: 'New member',
    email: invitation.email,
    password: 'password123456',
    invitationToken: invitation.token,
  });
  expect(signup.status).toBe(202);
  signup = await request(app)
    .post('/api/v1/auth/verify-email')
    .send({
      challengeId: signup.body.data.challengeId,
      code: sendEmail.mock.calls.at(-1)[0].text.match(/\b\d{6}\b/)[0],
      invitationToken: invitation.token,
    });
  expect(signup.status).toBe(200);
  expect(signup.body.data.user.orgId).toBeNull();
  const result = await request(app)
    .post('/api/v1/invitations/accept')
    .set('Authorization', `Bearer ${signup.body.data.accessToken}`)
    .send({ token: invitation.token });
  expect(result.status).toBe(200);
  expect(result.body.data.user).toMatchObject({
    orgId: org.id,
    role: 'staff',
    hasCompletedOnboarding: true,
  });
  expect(jwt.verify(result.body.data.accessToken, process.env.JWT_ACCESS_SECRET)).toMatchObject({
    orgId: org.id,
    role: 'staff',
  });
  expect((await Invitations.findById(stored.id)).status).toBe('accepted');
  const members = await request(app)
    .get(`/api/v1/organizations/${org.id}/members`)
    .set('Authorization', ownerToken);
  expect(members.body.data.some((member) => member.email === newMemberEmail)).toBe(true);
  const list = await request(app)
    .get(`/api/v1/organizations/${org.id}/invitations`)
    .set('Authorization', ownerToken);
  expect(JSON.stringify(list.body)).not.toContain('tokenHash');
  const replay = await request(app)
    .post('/api/v1/invitations/accept')
    .set('Authorization', `Bearer ${result.body.data.accessToken}`)
    .send({ token: invitation.token });
  expect(replay.status).toBe(400);
  const oldAccess = await request(app)
    .get('/api/v1/contracts')
    .set('Authorization', `Bearer ${signup.body.data.accessToken}`);
  expect(oldAccess.status).toBe(401);
});

test('non-owner, cross-organization owner and invalid roles cannot invite', async () => {
  const staff = await makeUser('staff', org._id);
  const another = await OrganizationModel.create({ name: 'Another company' });
  const otherOwner = await makeUser('owner', another._id);
  for (const user of [staff, otherOwner]) {
    const response = await request(app)
      .post(`/api/v1/organizations/${org.id}/invitations`)
      .set('Authorization', bearer(user))
      .send({ email: 'forbidden@example.com', role: 'staff' });
    expect(response.status).toBe(403);
  }
  const deliveriesBefore = sendInvitationEmail.mock.calls.length;
  for (const role of ['owner', 'administrator', 'manager', 'expert', 'user']) {
    const response = await request(app)
      .post(`/api/v1/organizations/${another.id}/invitations`)
      .set('Authorization', bearer(otherOwner))
      .send({ email: 'forbidden@example.com', role });
    expect(response.status).toBe(400);
  }
  expect(sendInvitationEmail.mock.calls.length).toBe(deliveriesBefore);
  expect(await Invitations.countDocuments({ email: 'forbidden@example.com' })).toBe(0);
});

test('wrong email, expired invitation and revoked invitation cannot be accepted', async () => {
  const invitation = await invite();
  const wrong = await makeUser();
  expect((await accept(wrong, invitation.token)).status).toBe(403);
  const intended = await makeUser('user', undefined, invitation.email);
  await Invitations.updateOne({ _id: invitation.data.id }, { $set: { expiresAt: new Date(0) } });
  expect((await accept(intended, invitation.token)).status).toBe(400);
  const fresh = await invite();
  const freshUser = await makeUser('user', undefined, fresh.email);
  const revoked = await request(app)
    .delete(`/api/v1/organizations/${org.id}/invitations/${fresh.data.id}`)
    .set('Authorization', ownerToken);
  expect(revoked.status).toBe(200);
  expect((await accept(freshUser, fresh.token)).status).toBe(400);
  expect(await orgOf(intended.id)).toBeUndefined();
  expect(await orgOf(freshUser.id)).toBeUndefined();
});

test('a standalone personal account cannot be invited', async () => {
  const user = await makeUser();
  const response = await request(app)
    .post(`/api/v1/organizations/${org.id}/invitations`)
    .set('Authorization', ownerToken)
    .send({ email: user.email, role: 'staff' });
  expect(response.status).toBe(409);
  expect(response.body.error.code).toBe('EMAIL_ALREADY_REGISTERED');
  expect(await Invitations.countDocuments({ email: user.email })).toBe(0);
  expect(await orgOf(user.id)).toBeUndefined();
});

test('a new account joins only after acceptance and its old token stops working', async () => {
  const invitation = await invite();
  const user = await makeUser('user', undefined, invitation.email);
  const oldToken = bearer(user);
  expect(await orgOf(user.id)).toBeUndefined();
  const result = await accept(user, invitation.token);
  expect(result.status).toBe(200);
  expect(result.body.data.user).toMatchObject({ orgId: org.id, role: 'staff' });
  expect((await UserModel.findById(user.id)).permissionsVersion).toBe(1);
  expect((await Invitations.findById(invitation.data.id)).status).toBe('accepted');
  expect(await orgOf(user.id)).toBe(org.id);
  const stale = await request(app).get('/api/v1/contracts').set('Authorization', oldToken);
  expect(stale.status).toBe(401);
});

test('an account registered after the invitation was sent can still join', async () => {
  const invitation = await invite();
  const user = await makeUser('user', undefined, invitation.email);
  expect((await accept(user, invitation.token)).status).toBe(200);
  expect(await orgOf(user.id)).toBe(org.id);
});

test('deleting an organization releases its owner to a personal account that cannot be invited', async () => {
  const deleted = await OrganizationModel.create({ name: 'Short-lived company' });
  const formerOwner = await makeUser('owner', deleted._id);
  const removed = await request(app)
    .delete(`/api/v1/organizations/${deleted.id}`)
    .set('Authorization', bearer(formerOwner));
  expect(removed.status).toBe(204);
  expect(await orgOf(formerOwner.id)).toBeUndefined();
  // Deletion bumps permissionsVersion, so the former owner signs in again.
  formerOwner.testToken = (await sessionFor(await UserModel.findById(formerOwner.id))).accessToken;
  const me = await request(app).get('/api/v1/auth/workspaces').set('Authorization', bearer(formerOwner));
  expect(me.status).toBe(200);
  expect(me.body.data.items.map((item) => item.key)).toEqual(['personal']);
  const blocked = await request(app)
    .post(`/api/v1/organizations/${org.id}/invitations`)
    .set('Authorization', ownerToken)
    .send({ email: formerOwner.email, role: 'staff' });
  expect(blocked.status).toBe(409);
  expect(blocked.body.error.code).toBe('EMAIL_ALREADY_REGISTERED');
});

test('company membership blocks acceptance without consuming invitation', async () => {
  const invitation = await invite();
  const company = await OrganizationModel.create({ name: 'Other company' });
  const user = await makeUser('staff', company._id, invitation.email);
  expect((await accept(user, invitation.token)).status).toBe(409);
  expect(await orgOf(user.id)).toBe(company.id);
  expect((await Invitations.findById(invitation.data.id)).status).toBe('pending');
  const blocked = await request(app)
    .post(`/api/v1/organizations/${org.id}/invitations`)
    .set('Authorization', ownerToken)
    .send({ email: user.email, role: 'staff' });
  expect(blocked.status).toBe(409);
});

test('duplicate pending invitations are blocked; email failure permits retry', async () => {
  const invitation = await invite();
  const duplicate = await request(app)
    .post(`/api/v1/organizations/${org.id}/invitations`)
    .set('Authorization', ownerToken)
    .send({ email: invitation.email, role: 'staff' });
  expect(duplicate.status).toBe(409);
  const { AppError } = require('../dist/errors/AppError');
  sendInvitationEmail.mockRejectedValueOnce(new AppError('Email provider unavailable', 502));
  const failed = await request(app)
    .post(`/api/v1/organizations/${org.id}/invitations`)
    .set('Authorization', ownerToken)
    .send({ email: 'retry@example.com', role: 'staff' });
  expect(failed.status).toBe(502);
  expect((await Invitations.findOne({ email: 'retry@example.com' })).status).toBe(
    'delivery_failed',
  );
  await invite('retry@example.com');
});

test('concurrent acceptance consumes an invitation only once', async () => {
  const invitation = await invite();
  const user = await makeUser('user', undefined, invitation.email);
  const responses = await Promise.all([
    accept(user, invitation.token),
    accept(user, invitation.token),
  ]);
  expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
  expect(responses.every((response) => [200, 400, 401, 409].includes(response.status))).toBe(true);
  expect(await orgOf(user.id)).toBe(org.id);
});

test('invitation login and refresh skip automatic personal workspace creation', async () => {
  const invitation = await invite();
  let registration = await request(app).post('/api/v1/auth/register').send({
    name: 'Existing user',
    email: invitation.email,
    password: 'password123456',
  });
  expect(registration.status).toBe(202);
  registration = await request(app)
    .post('/api/v1/auth/verify-email')
    .send({
      challengeId: registration.body.data.challengeId,
      code: sendEmail.mock.calls.at(-1)[0].text.match(/\b\d{6}\b/)[0],
    });
  expect(registration.status).toBe(200);
  await UserModel.updateOne(
    { _id: registration.body.data.user.id },
    { $set: { hasCompletedOnboarding: true } },
  );
  const login = await request(app).post('/api/v1/auth/login').send({
    email: invitation.email,
    password: 'password123456',
    invitationToken: invitation.token,
    remember: true,
  });
  expect(login.status).toBe(200);
  expect(login.body.data.user.orgId).toBeNull();
  const refresh = await request(app).post('/api/v1/auth/refresh').send({
    refreshToken: login.body.data.refreshToken,
    invitationToken: invitation.token,
  });
  expect(refresh.status).toBe(200);
  expect(refresh.body.data.user.email).toBe(invitation.email);
  expect(jwt.verify(refresh.body.data.refreshToken, process.env.JWT_REFRESH_SECRET).remember).toBe(
    true,
  );
  expect(await orgOf(registration.body.data.user.id)).toBeUndefined();
});

test('simultaneous invitations assign only one organization', async () => {
  const first = await invite();
  const otherOrg = await OrganizationModel.create({ name: 'Competing company' });
  const otherOwner = await makeUser('owner', otherOrg._id);
  const second = await request(app)
    .post(`/api/v1/organizations/${otherOrg.id}/invitations`)
    .set('Authorization', bearer(otherOwner))
    .send({ email: first.email, role: 'staff' });
  expect(second.status).toBe(201);
  const secondToken = sendInvitationEmail.mock.calls.at(-1)[0].token;
  const user = await makeUser('user', undefined, first.email);
  const responses = await Promise.all([accept(user, first.token), accept(user, secondToken)]);
  expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
  expect(responses.every((response) => [200, 401, 409].includes(response.status))).toBe(true);
  const invitations = await Invitations.find({ email: first.email });
  expect(invitations.filter((item) => item.status === 'accepted')).toHaveLength(1);
  expect(invitations.filter((item) => item.status === 'pending')).toHaveLength(1);
  expect(await orgOf(user.id)).toBe(
    invitations.find((item) => item.status === 'accepted').orgId.toString(),
  );
});

test('received invitations are scoped to the authenticated email and never expose token hashes', async () => {
  const user = await makeUser();
  const own = await seedReceivedInvitation(user.email);
  const stranger = await makeUser();
  const response = await request(app)
    .get('/api/v1/invitations/received')
    .set('Authorization', bearer(user));
  expect(response.status).toBe(200);
  expect(response.body.data).toEqual([
    expect.objectContaining({ id: own.data.id, organizationName: org.name, role: 'staff' }),
  ]);
  expect(JSON.stringify(response.body)).not.toContain('tokenHash');
  expect(JSON.stringify(response.body)).not.toContain(own.token);
  const others = await request(app)
    .get('/api/v1/invitations/received')
    .set('Authorization', bearer(stranger));
  expect(others.body.data).toEqual([]);
  const stolen = await request(app)
    .post(`/api/v1/invitations/received/${own.data.id}/accept`)
    .set('Authorization', bearer(stranger));
  expect(stolen.status).toBe(400);
  const declined = await request(app)
    .post(`/api/v1/invitations/received/${own.data.id}/decline`)
    .set('Authorization', bearer(stranger));
  expect(declined.status).toBe(400);
  expect((await Invitations.findById(own.data.id)).status).toBe('pending');
});

test('dashboard acceptance assigns orgId and role without needing the email token', async () => {
  const email = `received${++sequence}@example.com`;
  const invitation = await seedReceivedInvitation(email, 'staff');
  const user = await makeUser('user', undefined, email);
  const response = await request(app)
    .post(`/api/v1/invitations/received/${invitation.data.id}/accept`)
    .set('Authorization', bearer(user));
  expect(response.status).toBe(200);
  expect(response.body.data.user).toMatchObject({ orgId: org.id, role: 'staff' });
  expect(jwt.verify(response.body.data.accessToken, process.env.JWT_ACCESS_SECRET)).toMatchObject({
    orgId: org.id,
    role: 'staff',
  });
  expect((await Invitations.findById(invitation.data.id)).status).toBe('accepted');
});

test('declining removes the notification and expired invitations cannot be acted on', async () => {
  const user = await makeUser();
  const invitation = await seedReceivedInvitation(user.email);
  const response = await request(app)
    .post(`/api/v1/invitations/received/${invitation.data.id}/decline`)
    .set('Authorization', bearer(user));
  expect(response.status).toBe(200);
  expect((await Invitations.findById(invitation.data.id)).status).toBe('declined');
  expect(await orgOf(user.id)).toBeUndefined();
  expect((await accept(user, invitation.token)).status).toBe(400);
  const expired = await seedReceivedInvitation(user.email);
  await Invitations.updateOne({ _id: expired.data.id }, { $set: { expiresAt: new Date(0) } });
  const inbox = await request(app)
    .get('/api/v1/invitations/received')
    .set('Authorization', bearer(user));
  expect(inbox.body.data).toEqual([]);
  expect(
    (
      await request(app)
        .post(`/api/v1/invitations/received/${expired.data.id}/accept`)
        .set('Authorization', bearer(user))
    ).status,
  ).toBe(400);
});

test('acceptance racing organization deletion never leaves an orphan member', async () => {
  const otherOrg = await OrganizationModel.create({ name: 'Deletable company' });
  const otherOwner = await makeUser('owner', otherOrg._id);
  const email = 'delete-race@example.com';
  const sent = await request(app)
    .post(`/api/v1/organizations/${otherOrg.id}/invitations`)
    .set('Authorization', bearer(otherOwner))
    .send({ email, role: 'staff' });
  expect(sent.status).toBe(201);
  const token = sendInvitationEmail.mock.calls.at(-1)[0].token;
  const user = await makeUser('user', undefined, email);
  await Promise.all([
    accept(user, token),
    request(app)
      .delete(`/api/v1/organizations/${otherOrg.id}`)
      .set('Authorization', bearer(otherOwner)),
  ]);
  const joined = await orgOf(user.id);
  if (joined) expect(await OrganizationModel.exists({ _id: joined })).toBeTruthy();
  else expect((await Invitations.findById(sent.body.data.id)).status).toBe('revoked');
});
