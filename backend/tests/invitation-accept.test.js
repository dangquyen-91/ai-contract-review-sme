// Unit test cases for MEM-07 acceptInvitation (UTCID01–UTCID23 in the test-case sheet).
const {
  DAY, start, stop, account, ownerWithCompany, seedInvitation, call, errorOf, statusOf, membershipOf,
  UserModel, OrganizationModel, OrganizationInvitationModel,
} = require('./helpers/invitations');
const { AuditEventModel } = require('../dist/models/auditEvent.model');
const { sessionOf } = require('./helpers/accounts');

const byToken = (token, user) => call('post', '/invitations/accept', user, { token });
const byId = (invitation, user) => call('post', `/invitations/received/${invitation.id}/accept`, user);
const UNUSABLE = 'Lời mời không hợp lệ, đã hết hạn, đã bị thu hồi hoặc đã được sử dụng.';
const PERSONAL = 'Lời mời chỉ dành cho tài khoản mới đăng ký bằng email được mời. Tài khoản cá nhân đã có không thể tham gia tổ chức.';
/** An invitation, then the new account the invitee registers with the invited email. */
async function invited(fields = {}, role = 'user', orgId) {
  const { company, owner } = await ownerWithCompany();
  const seeded = await seedInvitation(company, owner, fields);
  const user = await account(role, orgId, { email: seeded.invitation.email, hasCompletedOnboarding: false });
  return { company, owner, user, ...seeded };
}

beforeAll(start);
afterAll(stop);

test('UTCID01: accepting by email link joins the organization as Staff', async () => {
  const { company, owner, user, token, invitation } = await invited();
  const response = await byToken(token, user);
  expect(response.status).toBe(200);
  expect(response.headers['cache-control']).toBe('no-store');
  expect(response.body.data.user).toMatchObject({ id: user.id, role: 'staff', orgId: company.id, hasCompletedOnboarding: true });
  expect(await membershipOf(user)).toMatchObject({ orgId: company._id, role: 'staff', invitedBy: owner._id });
  const stored = await OrganizationInvitationModel.findById(invitation._id);
  expect(stored.status).toBe('accepted');
  expect(String(stored.acceptedBy)).toBe(user.id);
  expect(stored.acceptedAt).toBeInstanceOf(Date);
});

test('UTCID02: accepting by invitation ID in the app joins the organization', async () => {
  const { company, user, invitation } = await invited();
  const response = await byId(invitation, user);
  expect(response.status).toBe(200);
  expect(response.body.data.user).toMatchObject({ role: 'staff', orgId: company.id });
  expect(await statusOf(invitation)).toBe('accepted');
});

test('UTCID03: the last free seat can be taken', async () => {
  const { company, user, token } = await invited();
  await account('staff', company._id);
  expect((await byToken(token, user)).status).toBe(200);
});

test('UTCID04: a full organization is rejected and the invitation stays pending', async () => {
  const { company, user, token, invitation } = await invited();
  await account('staff', company._id);
  await account('staff', company._id);
  const response = await byToken(token, user);
  expect(response.status).toBe(403);
  expect(errorOf(response)).toBe('Đã đạt giới hạn thành viên. Vui lòng nâng cấp gói hoặc xóa bớt thành viên.');
  expect(await membershipOf(user)).toBeNull();
  expect(await statusOf(invitation)).toBe('pending');
});

test('UTCID05: an account with another email is rejected', async () => {
  const { token, invitation } = await invited();
  const stranger = await account();
  const response = await byToken(token, stranger);
  expect(response.status).toBe(403);
  expect(errorOf(response)).toBe('Vui lòng đăng nhập bằng email đã nhận lời mời.');
  expect(await membershipOf(stranger)).toBeNull();
  expect(await statusOf(invitation)).toBe('pending');
});

test('UTCID06: the invitation ID of another email is rejected', async () => {
  const { invitation } = await invited();
  const stranger = await account();
  const response = await byId(invitation, stranger);
  expect(response.status).toBe(400);
  expect(errorOf(response)).toBe('Lời mời không còn hiệu lực.');
  expect(await membershipOf(stranger)).toBeNull();
  expect(await statusOf(invitation)).toBe('pending');
});

test.each([
  ['UTCID07: an expired invitation', { expiresAt: new Date(Date.now() - DAY) }],
  ['UTCID08: a revoked invitation', { status: 'revoked' }],
])('%s is rejected', async (_name, fields) => {
  const { user, token } = await invited(fields);
  const response = await byToken(token, user);
  expect(response.status).toBe(400);
  expect(errorOf(response)).toBe(UNUSABLE);
  expect(await membershipOf(user)).toBeNull();
});

test('UTCID09: an invitation cannot be used twice', async () => {
  const { user, token } = await invited();
  expect((await byToken(token, user)).status).toBe(200);
  user.testSession = await sessionOf(user);
  const response = await byToken(token, user);
  expect(response.status).toBe(400);
  expect(errorOf(response)).toBe(UNUSABLE);
});

test('UTCID10: a current member of the same organization is rejected', async () => {
  const { company, owner } = await ownerWithCompany();
  const staff = await account('staff', company._id);
  const { token, invitation } = await seedInvitation(company, owner, { email: staff.email });
  const response = await byToken(token, staff);
  expect(response.status).toBe(409);
  expect(errorOf(response)).toBe('Người dùng này đã là thành viên.');
  expect(await statusOf(invitation)).toBe('pending');
});

test('UTCID11: a member of another organization is rejected', async () => {
  const other = await ownerWithCompany('Công ty khác');
  const { user, token, invitation } = await invited({}, 'staff', other.company._id);
  const response = await byToken(token, user);
  expect(response.status).toBe(409);
  expect(errorOf(response)).toBe('Người dùng này đã thuộc tổ chức khác.');
  expect((await membershipOf(user)).orgId).toEqual(other.company._id);
  expect(await statusOf(invitation)).toBe('pending');
});

test('UTCID12: a system account is rejected', async () => {
  const { user, token, invitation } = await invited({}, 'manager');
  const response = await byToken(token, user);
  expect(response.status).toBe(409);
  expect(errorOf(response)).toBe('Chỉ tài khoản cá nhân mới tham gia được tổ chức.');
  expect(await statusOf(invitation)).toBe('pending');
});

test('UTCID13: an invitation of a deleted organization is rejected', async () => {
  const { company, user, invitation } = await invited();
  await OrganizationModel.deleteOne({ _id: company._id });
  const response = await byId(invitation, user);
  expect(response.status).toBe(409);
  expect(errorOf(response)).toBe('Tổ chức không còn tồn tại.');
  expect(await membershipOf(user)).toBeNull();
});

test('UTCID14: a token with the wrong format is rejected', async () => {
  const { user } = await invited();
  const response = await byToken('a'.repeat(63), user);
  expect(response.status).toBe(400);
  expect(errorOf(response)).toBe('Liên kết lời mời không hợp lệ.');
});

test('UTCID15: a request without an access token is rejected', async () => {
  const { user, token, invitation } = await invited();
  const response = await byToken(token);
  expect(response.status).toBe(401);
  expect(errorOf(response)).toBe('Vui lòng đăng nhập để tiếp tục.');
  expect((await UserModel.findById(user.id)).hasCompletedOnboarding).toBe(false);
  expect(await statusOf(invitation)).toBe('pending');
});

test('UTCID16: an account registered after the invitation was sent can still join', async () => {
  const { company, owner } = await ownerWithCompany();
  const { token, invitation } = await seedInvitation(company, owner);
  const user = await account('user', undefined, { email: invitation.email });
  expect((await byToken(token, user)).status).toBe(200);
  expect((await membershipOf(user)).orgId).toEqual(company._id);
});

test('UTCID17: a former Owner whose organization was deleted is a personal account and cannot join another one', async () => {
  const old = await ownerWithCompany('Công ty đã giải thể');
  expect((await call('delete', `/organizations/${old.company.id}`, old.owner)).status).toBe(204);
  old.owner.testSession = await sessionOf(old.owner);
  const { company, owner } = await ownerWithCompany();
  const { token, invitation } = await seedInvitation(company, owner, { email: old.owner.email });
  const response = await byToken(token, old.owner);
  expect(response.status).toBe(409);
  expect(response.body.error.code).toBe('PERSONAL_ACCOUNT_CANNOT_JOIN');
  expect(errorOf(response)).toBe(PERSONAL);
  expect(await membershipOf(old.owner)).toBeNull();
  expect(await statusOf(invitation)).toBe('pending');
});

test('UTCID18: the same invitation accepted twice at the same time is used once', async () => {
  const { company, user, token } = await invited();
  const responses = await Promise.all([byToken(token, user), byToken(token, user)]);
  expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
  expect((await membershipOf(user)).orgId).toEqual(company._id);
});

test('UTCID19: two invitations accepted at the same time join only one organization', async () => {
  const first = await ownerWithCompany();
  const other = await ownerWithCompany('Công ty cạnh tranh');
  const { token, invitation } = await seedInvitation(first.company, first.owner);
  const second = await seedInvitation(other.company, other.owner, { email: invitation.email });
  const user = await account('user', undefined, { email: invitation.email });
  const responses = await Promise.all([byToken(token, user), byToken(second.token, user)]);
  expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
  const statuses = [await statusOf(invitation), await statusOf(second.invitation)].sort();
  expect(statuses).toEqual(['accepted', 'pending']);
  const accepted = (await statusOf(invitation)) === 'accepted' ? invitation : second.invitation;
  expect((await membershipOf(user)).orgId).toEqual(accepted.orgId);
});

test('UTCID20: accepting while the organization is deleted never leaves an orphan member', async () => {
  const { company, owner, user, token, invitation } = await invited();
  await Promise.all([byToken(token, user), call('delete', `/organizations/${company.id}`, owner)]);
  const membership = await membershipOf(user);
  if (membership) expect(await OrganizationModel.exists({ _id: membership.orgId })).toBeTruthy();
  else expect(await statusOf(invitation)).not.toBe('accepted');
});

test('UTCID21: a personal account created before the invitation cannot join, by link or in the app', async () => {
  const { company, owner } = await ownerWithCompany();
  const person = await account('user', undefined, { hasCompletedOnboarding: false });
  const { token, invitation } = await seedInvitation(company, owner, { email: person.email });
  for (const response of [await byToken(token, person), await byId(invitation, person)]) {
    expect(response.status).toBe(409);
    expect(errorOf(response)).toBe(PERSONAL);
  }
  expect(await membershipOf(person)).toBeNull();
  expect(await statusOf(invitation)).toBe('pending');
});

test('UTCID22: an account that signed up on its own after the invitation and was set up as personal cannot join', async () => {
  const { company, owner } = await ownerWithCompany();
  const { token, invitation } = await seedInvitation(company, owner);
  const person = await account('user', undefined, { email: invitation.email, hasCompletedOnboarding: true, accountType: 'personal' });
  for (const response of [await byToken(token, person), await byId(invitation, person)]) {
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('PERSONAL_ACCOUNT_CANNOT_JOIN');
  }
  expect(await membershipOf(person)).toBeNull();
  expect(await statusOf(invitation)).toBe('pending');
});

test('UTCID23: joining is written to the activity log of the organization', async () => {
  const { company, user, invitation } = await invited();
  expect((await byId(invitation, user)).status).toBe(200);
  const events = await AuditEventModel.find({ orgId: company._id, action: 'invitation.accept' }).lean();
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({ actorId: user._id, actorRole: 'staff', target: { type: 'invitation', label: user.email } });
});
