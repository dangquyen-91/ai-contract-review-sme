// Unit test cases for WS-01 listWorkspaces (UTCID01–UTCID09 in the test-case sheet).
const { start, stop, account, ownerWithCompany, call } = require('./helpers/invitations');
const { sessionOf } = require('./helpers/accounts');
const { UserModel } = require('../dist/models/user.model');
const { MembershipModel } = require('../dist/models/membership.model');
const { SubscriptionPeriodModel } = require('../dist/models/subscription.model');
const { getSubscription } = require('../dist/services/billing/subscription.service');

const workspaces = (user) => call('get', '/auth/workspaces', user);
async function expectError(responsePromise, message, status) {
  const response = await responsePromise;
  expect(response.status).toBe(status);
  expect(response.body.error.message).toBe(message);
}
async function team() {
  const { company, owner } = await ownerWithCompany('Công ty Minh Tâm');
  return { company, owner, staff: await account('staff', company._id, { name: 'Lê Thu Hà', hasCompletedOnboarding: true }) };
}

beforeAll(start);
afterAll(stop);

test('UTCID01: a Staff member only sees the organization workspace, with its plan and units', async () => {
  const { company, staff } = await team();
  const response = await workspaces(staff);
  expect(response.status).toBe(200);
  const items = response.body.data.items;
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({ key: 'organization', id: company.id, name: 'Công ty Minh Tâm', role: 'staff' });
  expect(items[0]).toHaveProperty('plan');
});

test('UTCID02: the Owner is listed with the owner role', async () => {
  const { owner } = await team();
  const { body } = await workspaces(owner);
  expect(body.data.items.find((item) => item.key === 'organization').role).toBe('owner');
});

test('UTCID03: a user without an organization only has the personal workspace', async () => {
  const { body } = await workspaces(await account('user'));
  expect(body.data.items.map((item) => item.key)).toEqual(['personal']);
});

test('UTCID04: Administrator, Manager and Expert accounts have no workspace to switch to', async () => {
  for (const role of ['administrator', 'manager', 'expert']) {
    const response = await workspaces(await account(role));
    expect(response.status).toBe(200);
    expect(response.body.data.items).toEqual([]);
  }
});

test('UTCID05: the personal units reflect what was already used (2 of 3 leaves 1)', async () => {
  const user = await account('user');
  const subscription = await getSubscription(user.id, user.id);
  await SubscriptionPeriodModel.updateOne({ _id: subscription.periodId }, { $set: { analysisUsed: 2 } });
  const { body } = await workspaces(user);
  expect(body.data.items[0].analysis).toEqual({ available: 1, limit: 3 });
});

test('UTCID06: after leaving the organization the old session is rejected', async () => {
  const { staff } = await team();
  await MembershipModel.deleteOne({ userId: staff._id });
  await expectError(workspaces(staff), 'Quyền của tài khoản vừa thay đổi. Vui lòng tải lại trang.', 401);
});

test('UTCID07: after leaving the organization and signing in again only the personal workspace is left', async () => {
  const { staff } = await team();
  await MembershipModel.deleteOne({ userId: staff._id });
  staff.testSession = await sessionOf(staff);
  const { body } = await workspaces(staff);
  expect(body.data.items.map((item) => item.key)).toEqual(['personal']);
});

test('UTCID08: a signed-out request is rejected', async () => {
  await expectError(workspaces(), 'Vui lòng đăng nhập để tiếp tục.', 401);
});

test('UTCID09: a locked account is rejected', async () => {
  const user = await account('user');
  await UserModel.updateOne({ _id: user._id }, { isActive: false });
  await expectError(workspaces(user), 'Tài khoản đã bị khóa hoặc không còn tồn tại.', 401);
});
