// Unit test cases for MEM-11 resetInternalMemberPassword (UTCID01–UTCID08 in the test-case sheet).
const {
  start, stop, account, ownerWithCompany, call, errorOf, missingId, UserModel,
} = require('./helpers/invitations');
const { AuditEventModel } = require('../dist/models/auditEvent.model');

const create = (company, owner, body) => call('post', `/organizations/${company.id}/members/internal`, owner, body);
const reset = (company, owner, userId) => call('post', `/organizations/${company.id}/members/${userId}/reset-password`, owner);
const login = (email, password) => call('post', '/auth/login', undefined, { email, password });
const as = (response) => ({ testSession: { accessToken: response.body.data.accessToken } });
const NOT_FOUND = 'Không tìm thấy tài khoản nội bộ trong tổ chức.';
let sequence = 0;
const internal = async (company, owner) =>
  (await create(company, owner, { name: 'Vũ Lan', username: `noibo${++sequence}` })).body.data;

beforeAll(start);
afterAll(stop);

test('UTCID01: the Owner resets a forgotten password; the new temporary password must be changed at sign-in', async () => {
  const { company, owner } = await ownerWithCompany();
  const { loginEmail, temporaryPassword: first, member } = await internal(company, owner);
  const response = await reset(company, owner, member.id);
  expect(response.status).toBe(200);
  expect(response.headers['cache-control']).toBe('no-store');
  const { id, loginEmail: email, temporaryPassword: second } = response.body.data;
  expect({ id, email }).toEqual({ id: member.id, email: loginEmail });
  expect(second).toMatch(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[A-Za-z\d]{12}$/);
  expect(second).not.toBe(first);
  expect((await login(loginEmail, first)).status).toBe(401);
  const again = await login(loginEmail, second);
  expect(again.status).toBe(200);
  expect(again.body.data.user.mustChangePassword).toBe(true);
  expect(await AuditEventModel.exists({ action: 'member.reset_password', 'target.id': member.id })).toBeTruthy();
});

test('UTCID02: sessions opened with the old password end after the reset', async () => {
  const { company, owner } = await ownerWithCompany();
  const { loginEmail, temporaryPassword, member } = await internal(company, owner);
  const staff = as(await login(loginEmail, temporaryPassword));
  await call('post', '/profile/password', staff, { currentPassword: temporaryPassword, newPassword: 'Mat-khau-rieng-2026' });
  const signedIn = as(await login(loginEmail, 'Mat-khau-rieng-2026'));
  expect((await reset(company, owner, member.id)).status).toBe(200);
  expect((await call('get', '/profile', signedIn)).status).toBe(401);
  expect((await login(loginEmail, 'Mat-khau-rieng-2026')).status).toBe(401);
  expect((await UserModel.findById(member.id)).mustChangePassword).toBe(true);
});

test('UTCID03: a Staff member who joined by invitation has no password the Owner can reset', async () => {
  const { company, owner } = await ownerWithCompany();
  const invited = await account('staff', company._id, { hasCompletedOnboarding: true });
  const response = await reset(company, owner, invited.id);
  expect(response.status).toBe(404);
  expect(errorOf(response)).toBe(NOT_FOUND);
});

test('UTCID04: the Owner cannot reset their own password here', async () => {
  const { company, owner } = await ownerWithCompany();
  const response = await reset(company, owner, owner.id);
  expect(response.status).toBe(404);
  expect(errorOf(response)).toBe(NOT_FOUND);
});

test('UTCID05: an internal account of another organization, or one that was removed, is not found', async () => {
  const { company, owner } = await ownerWithCompany();
  const other = await ownerWithCompany();
  const { member: foreign } = await internal(other.company, other.owner);
  expect((await reset(company, owner, foreign.id)).status).toBe(404);
  const { member: removed } = await internal(company, owner);
  expect((await call('delete', `/organizations/${company.id}/members/${removed.id}`, owner)).status).toBe(204);
  const response = await reset(company, owner, removed.id);
  expect(response.status).toBe(404);
  expect(errorOf(response)).toBe(NOT_FOUND);
  expect((await reset(company, owner, missingId())).status).toBe(404);
});

test('UTCID06: an invalid account ID is rejected', async () => {
  const { company, owner } = await ownerWithCompany();
  const response = await reset(company, owner, 'abc');
  expect(response.status).toBe(400);
  expect(errorOf(response)).toBe('Mã tài khoản không hợp lệ.');
});

test('UTCID07: Staff and the Owner of another organization cannot reset passwords', async () => {
  const { company, owner } = await ownerWithCompany();
  const { member } = await internal(company, owner);
  const staff = await account('staff', company._id, { hasCompletedOnboarding: true });
  const asStaff = await reset(company, staff, member.id);
  expect(asStaff.status).toBe(403);
  expect(errorOf(asStaff)).toBe('Bạn không có quyền thực hiện thao tác này.');
  const asOther = await reset(company, (await ownerWithCompany()).owner, member.id);
  expect(asOther.status).toBe(403);
  expect(errorOf(asOther)).toBe('Chỉ chủ tổ chức được quản lý lời mời và thành viên.');
});

test('UTCID08: a request without a token is rejected', async () => {
  const { company, owner } = await ownerWithCompany();
  const { member } = await internal(company, owner);
  const response = await reset(company, undefined, member.id);
  expect(response.status).toBe(401);
  expect(errorOf(response)).toBe('Vui lòng đăng nhập để tiếp tục.');
});
