// Unit test cases for ADM-02 createUser (UTCID01–UTCID06 in the test-case sheet).
const bcrypt = require('bcryptjs');
const { start, stop, account, handle, UserModel, AuditEventModel } = require('./helpers/admin');
const { createUser } = require('../dist/controllers/userManagement.controller');

beforeAll(start);
afterAll(stop);
const PASSWORD = 'Mat-khau-Kiem-Thu#2026';
let admin, sequence = 0;
beforeAll(async () => { admin = await account('administrator'); });
const input = (fields = {}) => ({ name: 'Phạm Văn Tạo', email: `tao-moi-${++sequence}@example.com`, password: PASSWORD, ...fields });
const create = (body) => handle(createUser, { user: { sub: admin.id, role: 'administrator' }, body });

test('UTCID01: an Administrator creates an Expert account that skips onboarding, and the creation is audited', async () => {
  const body = input({ role: 'expert' });
  const result = await create(body);
  expect(result.status).toBe(201);
  expect(result.body.data).toMatchObject({ name: 'Phạm Văn Tạo', email: body.email, role: 'expert', organization: null, isActive: true, emailVerified: false });
  const stored = await UserModel.findById(result.body.data.id).select('+passwordHash');
  expect(stored).toMatchObject({ platformRole: 'expert', hasCompletedOnboarding: true });
  expect(await bcrypt.compare(PASSWORD, stored.passwordHash)).toBe(true);
  const event = await AuditEventModel.findOne({ action: 'user.create', 'target.id': result.body.data.id }).lean();
  expect(event).toMatchObject({ actorRole: 'administrator', target: { label: body.email }, changes: { role: 'expert', isActive: true } });
  expect(JSON.stringify(event)).not.toContain(PASSWORD);
});

test('UTCID02: without a role a personal user is created and still has to complete onboarding', async () => {
  const result = await create(input());
  expect(result.body.data.role).toBe('user');
  expect(await UserModel.findById(result.body.data.id).lean()).toMatchObject({ platformRole: null, hasCompletedOnboarding: false });
});

test('UTCID03: an account can be created locked', async () => {
  const result = await create(input({ role: 'manager', isActive: false }));
  expect(result.body.data).toMatchObject({ role: 'manager', isActive: false });
});

test('UTCID04: an email already used by another account is rejected', async () => {
  const body = input();
  await create(body);
  const result = await create({ ...body, email: body.email.toUpperCase() });
  expect(result.error).toMatchObject({ code: 11000 });
  expect(await UserModel.countDocuments({ email: body.email })).toBe(1);
});

test('UTCID05: organization roles cannot be given when creating an account', async () => {
  for (const role of ['owner', 'staff']) expect((await create(input({ role }))).error).toMatchObject({ name: 'ZodError' });
});

test('UTCID06: a weak password, a short name or an unknown field is rejected', async () => {
  const issue = async (body) => (await create(body)).error.issues[0].message;
  expect(await issue(input({ password: 'ngan' }))).toBe('Mật khẩu cần ít nhất 12 ký tự.');
  expect((await create(input({ name: 'A' }))).error).toMatchObject({ name: 'ZodError' });
  expect((await create(input({ platformRole: 'administrator' }))).error).toMatchObject({ name: 'ZodError' });
});
