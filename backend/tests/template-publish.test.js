// Unit test cases for TPL-04 publishManagedTemplate (UTCID01–UTCID06 in the test-case sheet).
const {
  start, stop, manager, copy, edited, editable, builtin, publishManagedTemplate, retireManagedTemplate, saveManagedTemplate,
  publishedAccountTemplates, getTemplate, expectError, missingId,
} = require('./helpers/templates');

beforeAll(start);
afterAll(stop);
const publish = (user, template, revision = template.revision) => publishManagedTemplate(user.id, template.id, revision);

test('UTCID01: an edited copy is published at the version of its contract type', async () => {
  const user = await manager();
  const draft = await edited(user);
  const published = await publish(user, draft);
  const version = getTemplate('housing_purchase').version;
  expect(published).toMatchObject({ status: 'published', publishedVersion: version, hasUnpublishedChanges: false, revision: draft.revision + 1 });
  expect(published.publishedDefinition).toEqual(published.definition);
  expect(published.publishedDefinition.version).toBe(version);
});

test('UTCID02: republishing an edited built-in template raises its version by one', async () => {
  const user = await manager();
  const record = await builtin('life_insurance');
  const definition = editable(JSON.parse(record.draftJson));
  definition.sections[0].body = `${definition.sections[0].body}\nĐiều chỉnh của quản lý.`;
  const saved = await saveManagedTemplate(user.id, record.id, record.revision, definition);
  const published = await publish(user, saved);
  expect(published.publishedVersion).toBe(record.publishedVersion + 1);
});

test('UTCID03: a published template without changes cannot be published again', async () => {
  const user = await manager();
  const record = await builtin('labor');
  await expectError(publishManagedTemplate(user.id, record.id, record.revision), 'Mẫu không có thay đổi để phát hành.', 409);
});

test('UTCID04: a stale revision or an unknown template is rejected', async () => {
  const user = await manager();
  const draft = await edited(user);
  const STALE = 'Mẫu đã thay đổi hoặc không tồn tại. Hãy tải lại.';
  await expectError(publish(user, draft, draft.revision - 1), STALE, 409);
  await expectError(publishManagedTemplate(user.id, missingId(), 0), STALE, 409);
});

test('UTCID05: a published copy is offered to users when they draft', async () => {
  const user = await manager();
  const published = await publish(user, await edited(user, 'service'));
  const offered = await publishedAccountTemplates(false);
  expect(offered.some((template) => template.id === published.id)).toBe(true);
});

test('UTCID06: a retired template can be published again without changes', async () => {
  const user = await manager();
  const published = await publish(user, await edited(user));
  const retired = await retireManagedTemplate(user.id, published.id, published.revision);
  await expect(publish(user, retired)).resolves.toMatchObject({ status: 'published', publishedVersion: published.publishedVersion + 1 });
});

test('UTCID07: a new copy that was never edited can be published as is', async () => {
  const user = await manager();
  const draft = await copy(user, 'sales');
  await expect(publish(user, draft)).resolves.toMatchObject({ status: 'published', publishedVersion: getTemplate('sales').version });
});
