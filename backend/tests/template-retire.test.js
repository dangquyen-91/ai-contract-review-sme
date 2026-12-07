// Unit test cases for TPL-05 retireManagedTemplate (UTCID01–UTCID05 in the test-case sheet).
const {
  start, stop, manager, copy, edited, publishManagedTemplate, retireManagedTemplate, saveManagedTemplate, editable,
  publishedAccountTemplates, expectError, missingId,
} = require('./helpers/templates');

beforeAll(start);
afterAll(stop);
const ONLY_PUBLISHED = 'Chỉ ngừng mẫu đã phát hành và chưa thay đổi.';
const published = async (user) => {
  const draft = await edited(user);
  return publishManagedTemplate(user.id, draft.id, draft.revision);
};
const retire = (user, template, revision = template.revision) => retireManagedTemplate(user.id, template.id, revision);

test('UTCID01: a published template is retired and no longer offered to users', async () => {
  const user = await manager();
  const template = await published(user);
  const retired = await retire(user, template);
  expect(retired).toMatchObject({ status: 'retired', revision: template.revision + 1, publishedVersion: template.publishedVersion });
  expect((await publishedAccountTemplates(true)).some((item) => item.id === template.id)).toBe(false);
});

test('UTCID02: a template that was never published cannot be retired', async () => {
  const user = await manager();
  await expectError(retire(user, await copy(user)), ONLY_PUBLISHED, 409);
});

test('UTCID03: a stale revision is rejected', async () => {
  const user = await manager();
  const template = await published(user);
  const saved = await saveManagedTemplate(user.id, template.id, template.revision, editable(template.definition, { name: 'Đổi tên sau khi phát hành' }));
  await expectError(retire(user, template), ONLY_PUBLISHED, 409);
  await expect(retire(user, saved)).resolves.toMatchObject({ status: 'retired' });
});

test('UTCID04: a retired template cannot be retired again', async () => {
  const user = await manager();
  const retired = await retire(user, await published(user));
  await expectError(retire(user, retired), ONLY_PUBLISHED, 409);
});

test('UTCID05: an unknown template cannot be retired', async () => {
  const user = await manager();
  await expectError(retireManagedTemplate(user.id, missingId(), 0), ONLY_PUBLISHED, 409);
});
