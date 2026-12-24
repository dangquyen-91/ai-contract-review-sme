// Unit test cases for ORG-01 createOrganization (UTCID01–UTCID16 in the test-case sheet).
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'organization-create-access';
process.env.JWT_REFRESH_SECRET = 'organization-create-refresh';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const request = require('supertest');
const { createApp } = require('../dist/app');
const { logger } = require('../dist/config/logger');
logger.silent = true;
const { UserModel } = require('../dist/models/user.model');
const { OrganizationModel } = require('../dist/models/organization.model');
const { MembershipModel } = require('../dist/models/membership.model');
const { SubscriptionPeriodModel, initializeSubscriptionModels } = require('../dist/models/subscription.model');
const { seedDefaultRoles } = require('../dist/services/identity/role.service');
const { createAccount } = require('./helpers/accounts');

let repl, app, sequence = 0;
const valid = {
  name: '  Công ty Minh Tâm  ',
  taxCode: '0312345673',
  industry: 'org-create-industry',
  addressDetails: { provinceCode: '01', wardCode: '00004', addressLine: '  12 Hoàng Hoa Thám  ' },
};
const account = (role = 'user', orgId) =>
  createAccount({ role, orgId, name: 'Org creator', email: `org-create-${++sequence}@example.com` });
const create = (user, body) =>
  request(app)
    .post('/api/v1/organizations')
    .set('Authorization', `Bearer ${user.testSession.accessToken}`)
    .send(body);
const errorOf = (response) => response.body.error.message;

beforeAll(async () => {
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(repl.getUri());
  await seedDefaultRoles();
  await initializeSubscriptionModels();
  await Promise.all([UserModel.init(), MembershipModel.init()]);
  app = createApp();
});
afterAll(async () => {
  await mongoose.disconnect();
  if (repl) await repl.stop();
});

// One organization per tax code: each case starts with the sample code free.
afterEach(() => OrganizationModel.deleteMany({}));

async function expectNothingCreated(user, before) {
  expect(await OrganizationModel.countDocuments()).toBe(before);
  expect(await MembershipModel.exists({ userId: user._id })).toBeNull();
}

test('UTCID01: a personal user creates an organization, becomes Owner and waits for verification before the trial', async () => {
  const user = await account();
  const response = await create(user, valid);
  expect(response.status).toBe(201);
  const organization = await OrganizationModel.findById(response.body.data.id ?? response.body.data._id);
  expect(organization.toObject()).toMatchObject({
    name: 'Công ty Minh Tâm',
    taxCode: '0312345673',
    address: '12 Hoàng Hoa Thám, Phường Ba Đình, Thành phố Hà Nội',
  });
  expect(await MembershipModel.findOne({ userId: user._id }).lean()).toMatchObject({ orgId: organization._id, role: 'owner' });
  expect((await UserModel.findById(user.id)).hasCompletedOnboarding).toBe(true);
  expect(response.body.data.verification.status).toBe('unverified');
  expect(await SubscriptionPeriodModel.exists({ orgId: organization._id })).toBeNull();
});

test('UTCID02: a tax code with a 3-digit branch code is accepted', async () => {
  const user = await account();
  const response = await create(user, { ...valid, taxCode: '0312345673-001' });
  expect(response.status).toBe(201);
});

test('UTCID03: a 9-digit tax code is rejected', async () => {
  const user = await account();
  const before = await OrganizationModel.countDocuments();
  const response = await create(user, { ...valid, taxCode: '031234567' });
  expect(response.status).toBe(400);
  expect(errorOf(response)).toBe('Mã số thuế gồm 10 chữ số hoặc 10 chữ số và mã chi nhánh 3 chữ số.');
  await expectNothingCreated(user, before);
});

test('UTCID04: a 1-character name is rejected', async () => {
  const user = await account();
  const before = await OrganizationModel.countDocuments();
  const response = await create(user, { ...valid, name: 'A' });
  expect(response.status).toBe(400);
  await expectNothingCreated(user, before);
});

test('UTCID05: an industry typed by hand is saved as written; a too long one creates nothing', async () => {
  const typed = await account();
  const created = await create(typed, { ...valid, industry: '  Logistics và kho vận  ' });
  expect(created.status).toBe(201);
  expect(created.body.data.industry).toBe('Logistics và kho vận');
  const user = await account();
  const before = await OrganizationModel.countDocuments();
  const response = await create(user, { ...valid, industry: 'x'.repeat(101) });
  expect(response.status).toBe(400);
  expect(errorOf(response)).toBe('Ngành kinh doanh tối đa 100 ký tự.');
  await expectNothingCreated(user, before);
});

test('UTCID06: a ward outside the selected province is rejected', async () => {
  const user = await account();
  const before = await OrganizationModel.countDocuments();
  const response = await create(user, {
    ...valid,
    addressDetails: { ...valid.addressDetails, provinceCode: '79' },
  });
  expect(response.status).toBe(400);
  expect(errorOf(response)).toBe('Xã/phường không thuộc tỉnh/thành phố đã chọn.');
  await expectNothingCreated(user, before);
});

test('UTCID07: only a name without tax code, industry or address is rejected', async () => {
  const user = await account();
  const before = await OrganizationModel.countDocuments();
  const response = await create(user, { name: 'Nhóm mới' });
  expect(response.status).toBe(400);
  await expectNothingCreated(user, before);
});

test('UTCID08: an Owner who already has an organization cannot create another', async () => {
  const first = await OrganizationModel.create({ name: 'Existing company' });
  const owner = await account('owner', first._id);
  const before = await OrganizationModel.countDocuments();
  const response = await create(owner, valid);
  expect(response.status).toBe(403);
  expect(errorOf(response)).toBe('Bạn không có quyền thực hiện thao tác này.');
  expect(await OrganizationModel.countDocuments()).toBe(before);
});

test('UTCID09: a system account (Manager) cannot create an organization', async () => {
  const manager = await account('manager');
  const response = await create(manager, valid);
  expect(response.status).toBe(403);
  expect(errorOf(response)).toBe('Bạn không có quyền thực hiện thao tác này.');
});

test('UTCID10: an owner whose organization was deleted can create another', async () => {
  const user = await account();
  const first = await create(user, valid);
  expect(first.status).toBe(201);
  const orgId = first.body.data.id ?? first.body.data._id;
  // The owner leaves (organization deleted) and creates a new organization.
  await MembershipModel.deleteOne({ userId: user._id });
  await OrganizationModel.deleteOne({ _id: orgId });
  await UserModel.updateOne({ _id: user._id }, { $inc: { permissionsVersion: 1 } });
  const fresh = await UserModel.findById(user.id);
  const { sessionFor } = require('../dist/services/identity/auth.service');
  const second = await request(app)
    .post('/api/v1/organizations')
    .set('Authorization', `Bearer ${(await sessionFor(fresh, true)).accessToken}`)
    .send(valid);
  expect(second.status).toBe(201);
  const newOrgId = second.body.data.id ?? second.body.data._id;
  expect(await SubscriptionPeriodModel.exists({ orgId: newOrgId })).toBeNull();
});

test('UTCID11: a request without an access token is rejected', async () => {
  const before = await OrganizationModel.countDocuments();
  const response = await request(app).post('/api/v1/organizations').send(valid);
  expect(response.status).toBe(401);
  expect(errorOf(response)).toBe('Vui lòng đăng nhập để tiếp tục.');
  expect(await OrganizationModel.countDocuments()).toBe(before);
});

test.each([
  ['UTCID12: Staff of an organization', 'staff'],
  ['UTCID13: an Administrator', 'administrator'],
  ['UTCID14: an Expert', 'expert'],
])('%s cannot create an organization', async (_name, role) => {
  const host = role === 'staff' ? await OrganizationModel.create({ name: 'Công ty đang làm việc' }) : null;
  const user = await createAccount({ role, orgId: host?._id, name: 'Org creator', email: `org-create-${++sequence}@example.com` });
  const before = await OrganizationModel.countDocuments();
  const response = await create(user, valid);
  expect(response.status).toBe(403);
  expect(errorOf(response)).toBe('Bạn không có quyền thực hiện thao tác này.');
  expect(await OrganizationModel.countDocuments()).toBe(before);
});

test('UTCID15: the address list offered by the form has all 34 provinces and 3321 wards', async () => {
  const response = await request(app)
    .get('/api/v1/organizations/address-options')
    .set('Authorization', `Bearer ${(await account()).testSession.accessToken}`);
  expect(response.status).toBe(200);
  const { provinces } = response.body.data;
  expect(provinces).toHaveLength(34);
  expect(provinces.reduce((sum, province) => sum + province.wards.length, 0)).toBe(3321);
});

test('UTCID16: an account that chose personal at sign-up cannot create an organization', async () => {
  const user = await account();
  await UserModel.updateOne({ _id: user._id }, { $set: { hasCompletedOnboarding: true, accountType: 'personal' } });
  const before = await OrganizationModel.countDocuments();
  const response = await create(user, valid);
  expect(response.status).toBe(403);
  expect(errorOf(response)).toBe('Tài khoản cá nhân không thể tạo tổ chức. Vui lòng đăng ký tài khoản tổ chức.');
  expect(await OrganizationModel.countDocuments()).toBe(before);
});

const TAKEN = 'Mã số thuế này đã được đăng ký cho một tổ chức khác. Nếu đây là doanh nghiệp của bạn, hãy nhờ Chủ tổ chức mời bạn tham gia hoặc liên hệ LawScan.';

test('a tax code another organization uses is refused, whatever its separators; a branch code is separate', async () => {
  expect((await create(await account(), { ...valid, taxCode: '0312345673-001' })).status).toBe(201);
  const user = await account();
  const response = await create(user, { ...valid, name: 'Công ty Trùng', taxCode: '0312345673001' });
  expect(response.status).toBe(409);
  expect(response.body.error).toMatchObject({ code: 'TAX_CODE_TAKEN', message: TAKEN });
  await expectNothingCreated(user, 1);
  expect((await UserModel.findById(user.id)).hasCompletedOnboarding).toBe(false);
  expect((await create(user, { ...valid, name: 'Công ty Minh Tâm - Chi nhánh' })).status).toBe(201);
});

test('an organization saved before the rule still holds its tax code', async () => {
  await OrganizationModel.create({ name: 'Công ty cũ', taxCode: '0312345673-001' });
  expect((await create(await account(), { ...valid, taxCode: '0312345673001' })).status).toBe(409);
});

test('two simultaneous requests with one tax code create one organization', async () => {
  await OrganizationModel.init();
  const users = [await account(), await account()];
  const statuses = (await Promise.all(users.map((user) => create(user, valid)))).map((response) => response.status).sort();
  expect(statuses).toEqual([201, 409]);
  expect(await OrganizationModel.countDocuments()).toBe(1);
});

test('a made-up tax code with a wrong check digit is refused; real ones pass', async () => {
  const response = await create(await account(), { ...valid, taxCode: '0312345678' });
  expect(response.status).toBe(400);
  expect(errorOf(response)).toBe('Mã số thuế không hợp lệ. Vui lòng kiểm tra lại từng chữ số.');
  const { hasValidTaxCheckDigit } = require('../dist/utils/taxCode');
  for (const code of ['0101248141', '0300588569']) expect(hasValidTaxCheckDigit(code)).toBe(true);
});

test('a name another organization uses is refused, ignoring case and spacing', async () => {
  expect((await create(await account(), valid)).status).toBe(201);
  expect((await OrganizationModel.findOne()).nameKey).toBe('công ty minh tâm');
  const user = await account();
  const response = await create(user, { ...valid, name: 'CÔNG TY   minh TÂM', taxCode: '0101248141' });
  expect(response.status).toBe(409);
  expect(response.body.error.code).toBe('ORGANIZATION_NAME_TAKEN');
  await expectNothingCreated(user, 1);
  expect((await UserModel.findById(user.id)).hasCompletedOnboarding).toBe(false);
  expect((await create(user, { ...valid, name: 'Công ty Minh Tân', taxCode: '0101248141' })).status).toBe(201);
});

test('an organization saved before the name rule still holds its name', async () => {
  await OrganizationModel.create({ name: 'Công ty  Minh Tâm', taxCode: '0300588569' });
  const response = await create(await account(), valid);
  expect(response.status).toBe(409);
  expect(response.body.error.code).toBe('ORGANIZATION_NAME_TAKEN');
});

test('two simultaneous requests with one name create one organization', async () => {
  await OrganizationModel.init();
  const users = [await account(), await account()];
  const bodies = [valid, { ...valid, name: 'công ty minh tâm', taxCode: '0101248141' }];
  const responses = await Promise.all(users.map((user, index) => create(user, bodies[index])));
  expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
  expect(responses.find((response) => response.status === 409).body.error.code).toBe('ORGANIZATION_NAME_TAKEN');
  expect(await OrganizationModel.countDocuments()).toBe(1);
});
