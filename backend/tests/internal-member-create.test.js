// Unit test cases for MEM-10 createInternalMember (UTCID01–UTCID11 in the test-case sheet).
const {
  start, stop, account, ownerWithCompany, call, errorOf, membershipOf,
  UserModel, OrganizationModel,
} = require('./helpers/invitations');
const { AuditEventModel } = require('../dist/models/auditEvent.model');

const create = (company, owner, body) => call('post', `/organizations/${company.id}/members/internal`, owner, body);
const login = (email, password) => call('post', '/auth/login', undefined, { email, password });
const as = (response) => ({ testSession: { accessToken: response.body.data.accessToken } });
const USERNAME_RULE = 'Tên đăng nhập dài 3–30 ký tự, gồm chữ thường không dấu, số, dấu chấm, gạch ngang hoặc gạch dưới.';
const NOT_OWNER = 'Chỉ chủ tổ chức được quản lý lời mời và thành viên.';
let sequence = 0;
const username = () => `nhanvien${++sequence}`;
const staffCount = (company) => UserModel.countDocuments({ managedByOrgId: company._id });

beforeAll(start);
afterAll(stop);

test('UTCID01: the Owner creates an internal Staff account with a one-time temporary password', async () => {
  const { company, owner } = await ownerWithCompany('Công ty Đức Minh');
  const name = username();
  const response = await create(company, owner, { name: '  Lê Văn Bình  ', username: name.toUpperCase() });
  expect(response.status).toBe(201);
  expect(response.headers['cache-control']).toBe('no-store');
  const { loginEmail, temporaryPassword, member } = response.body.data;
  expect(loginEmail).toBe(`${name}@cong-ty-duc-minh.lawscan.local`);
  expect(temporaryPassword).toMatch(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[A-Za-z\d]{12}$/);
  expect(member).toMatchObject({ name: 'Lê Văn Bình', email: loginEmail, role: 'staff', isActive: true, managed: true });
  expect(await membershipOf({ _id: member.id })).toMatchObject({ role: 'staff' });
  const stored = await UserModel.findById(member.id);
  expect(stored).toMatchObject({ hasCompletedOnboarding: true });
  expect(String(stored.managedByOrgId)).toBe(company.id);
  expect(await AuditEventModel.exists({ action: 'member.create_internal', 'target.id': member.id })).toBeTruthy();
});

test('UTCID02: the new account signs in with the given password and works right away', async () => {
  const { company, owner } = await ownerWithCompany();
  const { loginEmail, temporaryPassword } = (await create(company, owner, { name: 'Phạm Thu', username: username() })).body.data;
  const signedIn = await login(loginEmail, temporaryPassword);
  expect(signedIn.status).toBe(200);
  expect(signedIn.body.data.user).toMatchObject({ role: 'staff', managed: true });
  const staff = as(signedIn);
  expect((await call('get', '/contracts', staff)).status).toBe(200);
  // Accounts created before this rule was dropped still carry the old flag.
  await UserModel.collection.updateOne({ email: loginEmail }, { $set: { mustChangePassword: true } });
  expect((await call('get', '/contracts', staff)).status).toBe(200);
  expect((await call('get', '/profile', staff)).status).toBe(200);
});

test('UTCID03: a username already used in the organization is rejected', async () => {
  const { company, owner } = await ownerWithCompany();
  const name = username();
  expect((await create(company, owner, { name: 'Ngô An', username: name })).status).toBe(201);
  const duplicate = await create(company, owner, { name: 'Ngô Bình', username: name });
  expect(duplicate.status).toBe(409);
  expect(duplicate.body.error.code).toBe('USERNAME_TAKEN');
  expect(errorOf(duplicate)).toBe('Tên đăng nhập này đã được dùng trong tổ chức. Vui lòng chọn tên khác.');
  expect(await staffCount(company)).toBe(1);
});

test('UTCID04: two organizations with the same name get different login domains', async () => {
  const first = await ownerWithCompany('Công ty An Phát');
  const second = await ownerWithCompany('Công ty An Phát');
  const name = username();
  expect((await create(first.company, first.owner, { name: 'Ngô An', username: name })).body.data.loginEmail)
    .toBe(`${name}@cong-ty-an-phat.lawscan.local`);
  expect((await create(second.company, second.owner, { name: 'Ngô An', username: name })).body.data.loginEmail)
    .toBe(`${name}@cong-ty-an-phat-2.lawscan.local`);
  expect((await OrganizationModel.findById(second.company.id)).accountDomain).toBe('cong-ty-an-phat-2');
});

test('UTCID05: usernames with accents, spaces or a leading dot are rejected', async () => {
  const { company, owner } = await ownerWithCompany();
  for (const value of ['nguyễn', 'co khoang', '.batdau']) {
    const response = await create(company, owner, { name: 'Lê Bình', username: value });
    expect(response.status).toBe(400);
    expect(errorOf(response)).toBe(USERNAME_RULE);
  }
  expect(await staffCount(company)).toBe(0);
});

test('UTCID06: a 3-character username is accepted; 2 characters and a 1-character name are rejected', async () => {
  const { company, owner } = await ownerWithCompany();
  expect((await create(company, owner, { name: 'Lê Bình', username: `a${++sequence % 10}b` })).status).toBe(201);
  const short = await create(company, owner, { name: 'Lê Bình', username: 'ab' });
  expect(short.status).toBe(400);
  expect(errorOf(short)).toBe(USERNAME_RULE);
  const name = await create(company, owner, { name: 'L', username: username() });
  expect(name.status).toBe(400);
  expect(errorOf(name)).toBe('Họ tên cần ít nhất 2 ký tự.');
});

test('UTCID07: an email or any other unknown field is rejected', async () => {
  const { company, owner } = await ownerWithCompany();
  const response = await create(company, owner, { name: 'Lê Bình', username: username(), email: 'x@y.vn' });
  expect(response.status).toBe(400);
  expect(await staffCount(company)).toBe(0);
});

test('UTCID08: internal accounts take a seat; the last free seat is used and the next one is refused', async () => {
  const { company, owner } = await ownerWithCompany();
  // The Free plan has 3 seats: the Owner and two Staff.
  expect((await create(company, owner, { name: 'Nhân viên', username: username() })).status).toBe(201);
  expect((await create(company, owner, { name: 'Nhân viên', username: username() })).status).toBe(201);
  const full = await create(company, owner, { name: 'Nhân viên', username: username() });
  expect(full.status).toBe(403);
  expect(full.body.error.code).toBe('MEMBER_LIMIT_REACHED');
  expect(await staffCount(company)).toBe(2);
});

test('UTCID09: Staff of the organization cannot create internal accounts', async () => {
  const { company } = await ownerWithCompany();
  const staff = await account('staff', company._id, { hasCompletedOnboarding: true });
  const response = await create(company, staff, { name: 'Đỗ Hà', username: username() });
  expect(response.status).toBe(403);
  expect(errorOf(response)).toBe('Bạn không có quyền thực hiện thao tác này.');
});

test('UTCID10: the Owner of another organization cannot create internal accounts here', async () => {
  const { company } = await ownerWithCompany();
  const other = await ownerWithCompany();
  const response = await create(company, other.owner, { name: 'Đỗ Hà', username: username() });
  expect(response.status).toBe(403);
  expect(errorOf(response)).toBe(NOT_OWNER);
  expect(await staffCount(company)).toBe(0);
});

test('UTCID11: a request without a token is rejected', async () => {
  const { company } = await ownerWithCompany();
  const response = await create(company, undefined, { name: 'Đỗ Hà', username: username() });
  expect(response.status).toBe(401);
  expect(errorOf(response)).toBe('Vui lòng đăng nhập để tiếp tục.');
});
