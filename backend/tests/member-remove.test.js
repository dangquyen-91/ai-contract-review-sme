// Unit test cases for MEM-05 removeMember (UTCID01–UTCID12 in the test-case sheet).
const {
  start, stop, account, ownerWithCompany, seedInvitation, call, errorOf, statusOf, membershipOf, missingId, UserModel,
} = require('./helpers/invitations');
const { sessionOf } = require('./helpers/accounts');
const { ContractModel } = require('../dist/models/contract.model');
const { getSubscription } = require('../dist/services/billing/subscription.service');

const remove = (orgId, userId, user) => call('delete', `/organizations/${orgId}/members/${userId}`, user);
async function team() {
  const { company, owner } = await ownerWithCompany();
  return { company, owner, staff: await account('staff', company._id, { hasCompletedOnboarding: true }) };
}

beforeAll(start);
afterAll(stop);

test('UTCID01: removing Staff ends the membership but keeps the account and the organization contracts', async () => {
  const { company, owner, staff } = await team();
  const contract = await ContractModel.create({ ownerType: 'organization', orgId: company._id, uploadedBy: staff._id, title: 'Hợp đồng thuê' });
  const before = (await UserModel.findById(staff.id)).permissionsVersion ?? 0;
  const response = await remove(company.id, staff.id, owner);
  expect(response.status).toBe(204);
  expect(await membershipOf(staff)).toBeNull();
  const kept = await UserModel.findById(staff.id);
  expect(kept).toMatchObject({ isActive: true, hasCompletedOnboarding: true, permissionsVersion: before + 1 });
  expect(String((await ContractModel.findById(contract._id)).orgId)).toBe(company.id);
});

test('UTCID02: a pending invitation sent to the removed member is revoked', async () => {
  const { company, owner, staff } = await team();
  const mine = await seedInvitation(company, owner, { email: staff.email });
  const someoneElse = await seedInvitation(company, owner);
  expect((await remove(company.id, staff.id, owner)).status).toBe(204);
  expect(await statusOf(mine.invitation)).toBe('revoked');
  expect(await statusOf(someoneElse.invitation)).toBe('pending');
});

test('UTCID03: the old access token of the removed member stops working', async () => {
  const { company, owner, staff } = await team();
  expect((await remove(company.id, staff.id, owner)).status).toBe(204);
  const response = await call('get', '/profile', staff);
  expect(response.status).toBe(401);
  expect(errorOf(response)).toBe('Quyền của tài khoản vừa thay đổi. Vui lòng tải lại trang.');
});

test('UTCID04: the Owner cannot be removed', async () => {
  const { company, owner } = await team();
  const response = await remove(company.id, owner.id, owner);
  expect(response.status).toBe(409);
  expect(errorOf(response)).toBe('Không thể xóa chủ tổ chức.');
  expect(await membershipOf(owner)).not.toBeNull();
});

test('UTCID05: a member of another organization cannot be removed through the own organization', async () => {
  const { company, owner } = await team();
  const other = await team();
  const response = await remove(company.id, other.staff.id, owner);
  expect(response.status).toBe(404);
  expect(errorOf(response)).toBe('Không tìm thấy thành viên trong tổ chức.');
  expect(await membershipOf(other.staff)).not.toBeNull();
});

test('UTCID06: a user that does not exist is rejected', async () => {
  const { company, owner } = await team();
  const response = await remove(company.id, missingId(), owner);
  expect(response.status).toBe(404);
  expect(errorOf(response)).toBe('Không tìm thấy thành viên trong tổ chức.');
});

test('UTCID07: the Owner cannot act on another organization', async () => {
  const { owner } = await team();
  const other = await team();
  const response = await remove(other.company.id, other.staff.id, owner);
  expect(response.status).toBe(403);
  expect(errorOf(response)).toBe('Chỉ chủ tổ chức được quản lý lời mời và thành viên.');
  expect(await membershipOf(other.staff)).not.toBeNull();
});

test('UTCID08: an invalid user ID is rejected', async () => {
  const { company, owner } = await team();
  const response = await remove(company.id, 'abc', owner);
  expect(response.status).toBe(400);
  expect(errorOf(response)).toBe('Mã tài khoản không hợp lệ.');
});

test('UTCID09: Staff cannot remove a member', async () => {
  const { company, staff } = await team();
  const colleague = await account('staff', company._id);
  const response = await remove(company.id, colleague.id, staff);
  expect(response.status).toBe(403);
  expect(errorOf(response)).toBe('Bạn không có quyền thực hiện thao tác này.');
  expect(await membershipOf(colleague)).not.toBeNull();
});

test('UTCID10: a request without a token is rejected', async () => {
  const { company, staff } = await team();
  const response = await remove(company.id, staff.id);
  expect(response.status).toBe(401);
  expect(errorOf(response)).toBe('Vui lòng đăng nhập để tiếp tục.');
  expect(await membershipOf(staff)).not.toBeNull();
});

test('UTCID11: removing the same member twice at the same time frees one seat only', async () => {
  const { company, owner, staff } = await team();
  const before = (await UserModel.findById(staff.id)).permissionsVersion ?? 0;
  const results = await Promise.all([remove(company.id, staff.id, owner), remove(company.id, staff.id, owner)]);
  expect(results.map((response) => response.status).sort()).toEqual([204, 404]);
  expect((await UserModel.findById(staff.id)).permissionsVersion).toBe(before + 1);
  expect((await getSubscription(owner.id, company.id)).members).toMatchObject({ count: 1, available: 2 });
});

test('UTCID12: a removed member becomes a personal account that cannot be invited again; the old token stays invalid', async () => {
  const { company, owner, staff } = await team();
  const old = staff.testSession;
  expect((await remove(company.id, staff.id, owner)).status).toBe(204);
  expect((await call('get', `/organizations/${company.id}`, staff)).status).toBe(401);
  staff.testSession = await sessionOf(staff);
  const items = (await call('get', '/auth/workspaces', staff)).body.data.items;
  expect(items.map((item) => item.key)).toEqual(['personal']);
  const again = await call('post', `/organizations/${company.id}/invitations`, owner, { email: staff.email, role: 'staff' });
  expect(again.status).toBe(409);
  expect(again.body.error.code).toBe('EMAIL_ALREADY_REGISTERED');
  staff.testSession = old;
  expect((await call('get', '/auth/workspaces', staff)).status).toBe(401);
});
