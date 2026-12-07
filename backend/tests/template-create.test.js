// Unit test cases for TPL-02 createManagedTemplate (UTCID01–UTCID04 in the test-case sheet).
const {
  start, stop, manager, edited, createManagedTemplate, publishManagedTemplate, getTemplate, ManagedTemplateModel,
} = require('./helpers/templates');

beforeAll(start);
afterAll(stop);

test('UTCID01: a draft copy of the published built-in template is created with the new name', async () => {
  const user = await manager();
  const template = await createManagedTemplate(user.id, 'service', 'Mẫu dịch vụ bảo trì');
  expect(template).toMatchObject({ code: 'service', status: 'draft', revision: 0, publishedVersion: 0, publishedDefinition: null });
  expect(template.definition).toMatchObject({ code: 'service', name: 'Mẫu dịch vụ bảo trì', version: 0 });
  expect(template.definition.sections).toEqual(getTemplate('service').sections);
});

test('UTCID02: the description of the built-in template is kept and the Manager is recorded', async () => {
  const user = await manager();
  const template = await createManagedTemplate(user.id, 'labor', 'Mẫu lao động');
  const record = await ManagedTemplateModel.findById(template.id).lean();
  expect(record).toMatchObject({ name: 'Mẫu lao động', description: getTemplate('labor').description });
  expect(String(record.createdBy)).toBe(user.id);
  expect(String(record.updatedBy)).toBe(user.id);
});

test('UTCID03: a copy starts from the latest published version of the built-in template', async () => {
  const user = await manager();
  const builtin = await ManagedTemplateModel.findOne({ builtinKey: 'sales' });
  const changed = JSON.parse(builtin.publishedJson);
  changed.sections[0].body = `${changed.sections[0].body}\nBản đã phát hành mới nhất.`;
  await ManagedTemplateModel.updateOne({ _id: builtin._id }, { $set: { publishedJson: JSON.stringify(changed) } });
  const template = await createManagedTemplate(user.id, 'sales', 'Mẫu mua bán mới');
  expect(template.definition.sections[0].body).toContain('Bản đã phát hành mới nhất.');
});

test('UTCID04: several copies of the same contract type can exist side by side', async () => {
  const user = await manager();
  const first = await createManagedTemplate(user.id, 'office_lease', 'Mẫu thuê 1');
  const second = await createManagedTemplate(user.id, 'office_lease', 'Mẫu thuê 2');
  expect(first.id).not.toBe(second.id);
  expect(await ManagedTemplateModel.countDocuments({ code: 'office_lease', status: 'draft' })).toBeGreaterThanOrEqual(2);
  const draft = await edited(user, 'office_lease');
  await expect(publishManagedTemplate(user.id, draft.id, draft.revision)).resolves.toMatchObject({ status: 'published' });
});
