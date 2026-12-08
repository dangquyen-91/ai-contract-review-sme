// Internal accounts beyond MEM-10/MEM-11: removal, the member list, reserved addresses and helpers.
const {
  start, stop, ownerWithCompany, call, membershipOf,
  UserModel, OrganizationModel,
} = require('./helpers/invitations');
const { sendEmail } = require('../dist/services/email/email.service');
const { accountDomainFor, isInternalEmail, temporaryPassword } = require('../dist/utils/internalAccount');

const create = (company, owner, body) => call('post', `/organizations/${company.id}/members/internal`, owner, body);
const remove = (company, owner, userId) => call('delete', `/organizations/${company.id}/members/${userId}`, owner);
const login = (email, password) => call('post', '/auth/login', undefined, { email, password });
const as = (response) => ({ testSession: { accessToken: response.body.data.accessToken } });
let sequence = 0;
const username = () => `nhanvien${++sequence}`;

beforeAll(start);
afterAll(stop);

test('removing an internal account locks it instead of turning it into a personal account', async () => {
  const { company, owner } = await ownerWithCompany();
  const { loginEmail, temporaryPassword: password, member } = (await create(company, owner, { name: 'Trịnh Nam', username: username() })).body.data;
  const staff = as(await login(loginEmail, password));
  expect((await remove(company, owner, member.id)).status).toBe(204);
  expect(await membershipOf({ _id: member.id })).toBeNull();
  expect((await UserModel.findById(member.id)).isActive).toBe(false);
  expect((await call('get', '/profile', staff)).status).toBe(401);
  expect((await login(loginEmail, password)).status).toBe(401);
});

test('the members list marks internal accounts', async () => {
  const { company, owner } = await ownerWithCompany('Công ty Danh Sách');
  const { member } = (await create(company, owner, { name: 'Hồ Yến', username: username() })).body.data;
  const response = await call('get', `/organizations/${company.id}/members`, owner);
  const byId = Object.fromEntries(response.body.data.map((item) => [item.id, item]));
  expect(byId[member.id].managed).toBe(true);
  expect(byId[owner.id].managed).toBe(false);
  expect(response.body.meta.accountDomain).toBe('cong-ty-danh-sach');
  const fresh = await ownerWithCompany('Công ty Mới Lập');
  const preview = await call('get', `/organizations/${fresh.company.id}/members`, fresh.owner);
  expect(preview.body.meta.accountDomain).toBe('cong-ty-moi-lap');
  expect((await OrganizationModel.findById(fresh.company.id)).accountDomain).toBeUndefined();
});

test('internal addresses cannot reset by email, register or be invited, and never receive mail', async () => {
  const { company, owner } = await ownerWithCompany();
  const forgot = await call('post', '/auth/forgot-password', undefined, { email: 'ai.do@cong-ty.lawscan.local' });
  expect(forgot.status).toBe(400);
  expect(forgot.body.error.code).toBe('MANAGED_ACCOUNT');
  const register = await call('post', '/auth/register', undefined, { name: 'Ai Đó', email: 'ai.do@cong-ty.lawscan.local', password: 'Mot-mat-khau-dai-2026' });
  expect(register.status).toBe(400);
  const invite = await call('post', `/organizations/${company.id}/invitations`, owner, { email: 'ai.do@cong-ty.lawscan.local', role: 'staff' });
  expect(invite.status).toBe(400);

  const fetchSpy = jest.spyOn(global, 'fetch');
  await sendEmail({ to: 'ai.do@cong-ty.lawscan.local', subject: 'x', text: 'y' });
  expect(fetchSpy).not.toHaveBeenCalled();
  fetchSpy.mockRestore();
});

test('helpers: domains, internal addresses and temporary passwords', () => {
  expect(accountDomainFor('Công ty TNHH Đức Minh')).toBe('cong-ty-tnhh-duc-minh');
  expect(accountDomainFor('!!!')).toBe('to-chuc');
  expect(isInternalEmail('a@fpt.lawscan.local')).toBe(true);
  expect(isInternalEmail('a@lawscan.local')).toBe(true);
  expect(isInternalEmail('a@notlawscan.local')).toBe(false);
  expect(isInternalEmail('a@gmail.com')).toBe(false);
  const passwords = new Set(Array.from({ length: 50 }, () => temporaryPassword()));
  expect(passwords.size).toBe(50);
  for (const password of passwords) expect(password).toMatch(/^(?=.*[a-z])(?=.*[A-Z])(?=.*[2-9])[A-HJ-NP-Za-km-z2-9]{12}$/);
});
