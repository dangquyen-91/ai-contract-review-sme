// Unit test cases for ADM-01 listUsers (UTCID01–UTCID06 in the test-case sheet).
const { start, stop, clearRecords, account, ownerWithCompany, handle, UserModel } = require('./helpers/admin');
const { listUsers } = require('../dist/controllers/userManagement.controller');

beforeAll(start);
afterAll(stop);
beforeEach(clearRecords);
const list = (query = {}) => handle(listUsers, { query });
const emails = (result) => result.body.data.users.map((user) => user.email);

test('UTCID01: accounts are listed newest first with their role and organization; deleted accounts are hidden', async () => {
  const expert = await account('expert');
  const { company, owner } = await ownerWithCompany('Công ty Danh Sách');
  const gone = await account('user');
  await UserModel.updateOne({ _id: gone._id }, { $set: { deletedAt: new Date() } });
  const result = await list();
  expect(result.status).toBe(200);
  expect(result.body.data).toMatchObject({ total: 2, page: 1, limit: 20 });
  expect(result.body.data.users).toEqual([
    expect.objectContaining({ id: owner.id, role: 'owner', organization: { id: company.id, name: 'Công ty Danh Sách' }, isActive: true, emailVerified: true }),
    expect.objectContaining({ id: expert.id, role: 'expert', organization: null }),
  ]);
});

test('UTCID02: accounts can be filtered by role, including personal users without an organization', async () => {
  const { company, owner } = await ownerWithCompany();
  const staff = await account('staff', company._id);
  const user = await account('user');
  const manager = await account('manager');
  expect(emails(await list({ role: 'owner' }))).toEqual([owner.email]);
  expect(emails(await list({ role: 'staff' }))).toEqual([staff.email]);
  expect(emails(await list({ role: 'user' }))).toEqual([user.email]);
  expect(emails(await list({ role: 'manager' }))).toEqual([manager.email]);
});

test('UTCID03: the search matches names and emails, and treats special characters as text', async () => {
  const found = await account('user', undefined, { name: 'Lê Thị Tìm Kiếm' });
  await account('user');
  expect(emails(await list({ search: 'tìm kiếm' }))).toEqual([found.email]);
  expect(emails(await list({ search: found.email.toUpperCase() }))).toEqual([found.email]);
  const result = await list({ search: '.*(' });
  expect(result.error).toBeUndefined();
  expect(result.body.data.total).toBe(0);
});

test('UTCID04: accounts can be filtered by locked or active status', async () => {
  const locked = await account('user', undefined, { isActive: false });
  await account('user');
  expect(emails(await list({ status: 'inactive' }))).toEqual([locked.email]);
  expect((await list({ status: 'active' })).body.data.total).toBe(1);
});

test('UTCID05: results are split into pages', async () => {
  for (let index = 0; index < 3; index++) await account('user');
  const result = await list({ page: '2', limit: '2' });
  expect(result.body.data).toMatchObject({ total: 3, page: 2, limit: 2 });
  expect(result.body.data.users).toHaveLength(1);
});

test('UTCID06: a page size above 100 or an unknown role is rejected', async () => {
  expect((await list({ limit: '101' })).error).toMatchObject({ name: 'ZodError' });
  expect((await list({ role: 'guest' })).error).toMatchObject({ name: 'ZodError' });
});
