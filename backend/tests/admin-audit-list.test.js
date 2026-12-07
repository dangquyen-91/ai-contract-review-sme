// Unit test cases for ADM-10 listAuditEvents (UTCID01–UTCID08 in the test-case sheet).
const { start, stop, clearRecords, account, ownerWithCompany, insert, id, AuditEventModel, UserModel } = require('./helpers/admin');
const { listAuditEvents } = require('../dist/services/audit/audit.service');

beforeAll(start);
afterAll(stop);
const at = (value) => new Date(value);
let admin, company, owner, personal, events;
beforeAll(async () => {
  await clearRecords();
  admin = await account('administrator', undefined, { name: 'Quản Trị Viên' });
  ({ company, owner } = await ownerWithCompany('Công ty Nhật Ký'));
  personal = await account('user', undefined, { name: 'Vũ Cá Nhân' });
  const gone = await account('user');
  await UserModel.deleteOne({ _id: gone._id });
  const event = (action, actorId, actorRole, createdAt, fields = {}) => ({ _id: id(), action, actorId, actorRole, createdAt, target: { type: 'user', id: null, label: null }, orgId: null, ...fields });
  events = {
    create: event('user.create', admin._id, 'administrator', at('2026-11-01T02:00:00Z'), { target: { type: 'user', id: 'u1', label: 'nguoi-moi@example.com' }, changes: { role: 'expert' } }),
    member: event('member.remove', owner._id, 'owner', at('2026-11-02T02:00:00Z'), { orgId: company._id, target: { type: 'user', id: 'u2', label: 'nhan-vien@example.com' } }),
    payment: event('payment.fulfilled', null, 'system', at('2026-11-03T16:59:59Z'), { orgId: personal._id, target: { type: 'payment', id: '7', label: 'business_starter' } }),
    deleted: event('account.password_change', gone._id, 'user', at('2026-11-03T17:00:00Z')),
  };
  await insert(AuditEventModel, Object.values(events));
});
const list = (filters = {}, page = 1, limit = 20) => listAuditEvents(page, limit, filters);
const actions = async (filters) => (await list(filters)).items.map((item) => item.action);

test('UTCID01: events are listed newest first with the actor, the target and what changed', async () => {
  const { items, total } = await list();
  expect(total).toBe(4);
  expect(items.map((item) => item.action)).toEqual(['account.password_change', 'payment.fulfilled', 'member.remove', 'user.create']);
  expect(items[3]).toMatchObject({
    actor: { id: admin.id, role: 'administrator', name: 'Quản Trị Viên', email: admin.email },
    target: { type: 'user', id: 'u1', label: 'nguoi-moi@example.com' }, changes: { role: 'expert' }, organization: null,
  });
});

test('UTCID02: the system and deleted accounts are named as such', async () => {
  const { items } = await list();
  expect(items.find((item) => item.action === 'payment.fulfilled').actor).toEqual({ id: null, role: 'system', name: 'Hệ thống', email: null });
  expect(items.find((item) => item.action === 'account.password_change').actor).toMatchObject({ name: 'Tài khoản đã xóa', email: null });
});

test('UTCID03: the workspace is shown as an organization or as a personal account', async () => {
  const { items } = await list();
  expect(items.find((item) => item.action === 'member.remove').organization).toEqual({ id: company.id, type: 'organization', name: 'Công ty Nhật Ký' });
  expect(items.find((item) => item.action === 'payment.fulfilled').organization).toEqual({ id: personal.id, type: 'personal', name: 'Vũ Cá Nhân' });
});

test('UTCID04: events can be filtered by action group', async () => {
  expect(await actions({ group: 'member' })).toEqual(['member.remove']);
  expect(await actions({ group: 'ai_job' })).toEqual([]);
});

test('UTCID05: dates are a half-open range', async () => {
  expect(await actions({ from: at('2026-11-02T02:00:00Z'), to: at('2026-11-03T17:00:00Z') })).toEqual(['payment.fulfilled', 'member.remove']);
  expect(await actions({ from: at('2026-11-03T17:00:00Z') })).toEqual(['account.password_change']);
});

test('UTCID06: the search matches the actor name or email and the target, with special characters as text', async () => {
  expect(await actions({ search: 'quản trị' })).toEqual(['user.create']);
  expect(await actions({ search: owner.email })).toEqual(['member.remove']);
  expect(await actions({ search: 'nhan-vien' })).toEqual(['member.remove']);
  expect(await actions({ search: '.*(' })).toEqual([]);
});

test('UTCID07: events are split into pages and the total counts every match', async () => {
  const page = await list({}, 2, 3);
  expect(page.total).toBe(4);
  expect(page.items.map((item) => item.action)).toEqual(['user.create']);
});

test('UTCID08: events can be kept to one organization and to several action groups, as the Owner activity log does', async () => {
  expect(await actions({ orgId: company.id })).toEqual(['member.remove']);
  expect(await actions({ groups: ['payment', 'member'] })).toEqual(['payment.fulfilled', 'member.remove']);
  expect(await actions({ orgId: company.id, groups: ['payment'] })).toEqual([]);
});
