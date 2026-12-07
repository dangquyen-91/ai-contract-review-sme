// Unit test cases for DRF-01 templateCatalog (UTCID01–UTCID07 in the test-case sheet).
const {
  start, stop, business, personal, account, actorOf, expectError, templateCatalog, UserModel, MembershipModel,
} = require('./helpers/drafts');
const { ManagedTemplateModel } = require('../dist/models/managedTemplate.model');

beforeAll(start);
afterAll(stop);
const NO_ACCESS = 'Bạn không có quyền soạn hợp đồng.';
const CHANGED = 'Quyền truy cập tổ chức đã thay đổi.';
const codesOf = (catalog) => catalog.templates.map((template) => template.code);

test('UTCID01: a business Owner sees the four business templates and the company details', async () => {
  const { ownerActor } = await business();
  const catalog = await templateCatalog(ownerActor);
  expect(codesOf(catalog)).toEqual(['labor', 'service', 'sales', 'office_lease']);
  expect(catalog).toMatchObject({ role: 'owner', organization: { name: 'Công ty TNHH Minh Tâm', taxCode: '0312345678', address: '12 Lê Lợi, Quận 1, TP. Hồ Chí Minh' } });
  expect(catalog.templates[1]).toMatchObject({ code: 'service', parties: [{ code: 'provider' }, { code: 'client' }] });
  expect(catalog.templates[1]).not.toHaveProperty('sections');
});

test('UTCID02: a Staff member sees the same business templates', async () => {
  const { staffActor } = await business();
  const catalog = await templateCatalog(staffActor);
  expect(codesOf(catalog)).toEqual(['labor', 'service', 'sales', 'office_lease']);
  expect(catalog.role).toBe('staff');
});

test('UTCID03: a personal account sees the personal templates and its own name', async () => {
  const { user, actor } = await personal();
  const catalog = await templateCatalog(actor);
  expect(codesOf(catalog)).toEqual(['labor', 'housing_purchase', 'life_insurance']);
  expect(catalog.templates[0].parties).toEqual([{ code: 'employee', name: 'Người lao động' }]);
  expect(catalog).toMatchObject({ role: 'user', organization: { name: user.name, taxCode: '', address: '' } });
});

test('UTCID04: a retired template is no longer offered', async () => {
  const { ownerActor } = await business();
  await templateCatalog(ownerActor);
  await ManagedTemplateModel.updateOne({ builtinKey: 'office_lease' }, { $set: { status: 'retired' } });
  try {
    expect(codesOf(await templateCatalog(ownerActor))).toEqual(['labor', 'service', 'sales']);
  } finally {
    await ManagedTemplateModel.updateOne({ builtinKey: 'office_lease' }, { $set: { status: 'published' } });
  }
});

test('UTCID05: platform roles and organization roles without a workspace cannot draft', async () => {
  for (const role of ['manager', 'expert', 'administrator']) await expectError(templateCatalog(actorOf(await account(role))), NO_ACCESS, 403);
  const { staff } = await business();
  await expectError(templateCatalog(actorOf(staff)), NO_ACCESS, 403);
});

test('UTCID06: a locked account cannot draft', async () => {
  const { owner, ownerActor } = await business();
  await UserModel.updateOne({ _id: owner._id }, { $set: { isActive: false } });
  await expectError(templateCatalog(ownerActor), CHANGED, 403);
});

test('UTCID07: a token whose role no longer matches the membership is rejected', async () => {
  const { staff, staffActor, company } = await business();
  await MembershipModel.deleteOne({ userId: staff._id, orgId: company._id });
  await expectError(templateCatalog(staffActor), CHANGED, 403);
  const { owner, company: other } = await business();
  await expectError(templateCatalog({ ...actorOf(owner, other._id), role: 'staff' }), CHANGED, 403);
});
