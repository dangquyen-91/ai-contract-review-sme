// Unit test cases for TPL-07 getManagedTemplate (UTCID01–UTCID04 in the test-case sheet).
const { start, stop, manager, copy, edited, builtin, getManagedTemplate, getTemplate, expectError, missingId } = require('./helpers/templates');

beforeAll(start);
afterAll(stop);

test('UTCID01: a built-in template has the same draft and published definition', async () => {
  const record = await builtin('service');
  const template = await getManagedTemplate(record.id);
  expect(template).toMatchObject({ id: record.id, code: 'service', status: 'published', publishedVersion: getTemplate('service').version });
  expect(template.definition).toEqual(template.publishedDefinition);
});

test('UTCID02: a copy that was never published has no published definition', async () => {
  const user = await manager();
  const draft = await copy(user);
  expect(await getManagedTemplate(draft.id)).toMatchObject({ status: 'draft', publishedDefinition: null, definition: { version: 0 } });
});

test('UTCID03: saved changes appear in the draft definition only', async () => {
  const user = await manager();
  const draft = await edited(user);
  const template = await getManagedTemplate(draft.id);
  expect(template.hasUnpublishedChanges).toBe(true);
  expect(template.definition.sections[0].body).toContain('Các bên cam kết thực hiện đúng thỏa thuận.');
});

test('UTCID04: an unknown template is not found', async () => {
  await expectError(getManagedTemplate(missingId()), 'Không tìm thấy mẫu hợp đồng.', 404);
});
