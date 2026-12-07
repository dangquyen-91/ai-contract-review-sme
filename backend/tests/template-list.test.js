// Unit test cases for TPL-01 listManagedTemplates (UTCID01–UTCID05 in the test-case sheet).
const { start, stop, manager, copy, listManagedTemplates, ManagedTemplateModel } = require('./helpers/templates');

beforeAll(start);
afterAll(stop);

test('UTCID01: the six built-in templates are created once and listed with their state', async () => {
  const first = await listManagedTemplates(1, '');
  await listManagedTemplates(1, '');
  expect(await ManagedTemplateModel.countDocuments()).toBe(6);
  expect(first).toMatchObject({ total: 6, page: 1, pages: 1 });
  expect(first.items.map((item) => item.code).sort()).toEqual(['housing_purchase', 'labor', 'life_insurance', 'office_lease', 'sales', 'service']);
  expect(first.items[0]).toMatchObject({ status: 'published', hasUnpublishedChanges: false });
  expect(first.items[0]).not.toHaveProperty('definition');
});

test('UTCID02: templates can be searched by name, newest first', async () => {
  const user = await manager();
  const older = await copy(user, 'labor', 'Mẫu lao động thời vụ');
  const newer = await copy(user, 'labor', 'Mẫu lao động bán thời gian');
  await ManagedTemplateModel.updateOne({ _id: older.id }, { $set: { updatedAt: new Date(Date.now() - 60_000) } }, { timestamps: false });
  const result = await listManagedTemplates(1, 'mẫu lao động');
  expect(result.items.map((item) => item.id)).toEqual([newer.id, older.id]);
  expect(result.items[0]).toMatchObject({ name: 'Mẫu lao động bán thời gian', status: 'draft' });
});

test('UTCID03: a search without matches gives one empty page', async () => {
  expect(await listManagedTemplates(1, 'không có mẫu nào như vậy')).toEqual({ items: [], total: 0, page: 1, pages: 1 });
});

test('UTCID04: regular-expression characters in the search are treated as text', async () => {
  await expect(listManagedTemplates(1, '[(*')).resolves.toMatchObject({ total: 0 });
});

test('UTCID05: more than 20 templates are split into pages of 20', async () => {
  const user = await manager();
  const total = await ManagedTemplateModel.countDocuments();
  for (let i = total; i < 21; i++) await copy(user, 'service', `Mẫu phân trang ${i}`);
  const all = await ManagedTemplateModel.countDocuments();
  expect((await listManagedTemplates(1, '')).items).toHaveLength(20);
  expect(await listManagedTemplates(2, '')).toMatchObject({ total: all, page: 2, pages: Math.ceil(all / 20) });
  expect((await listManagedTemplates(2, '')).items).toHaveLength(all - 20);
});
