// Unit test cases for TPL-06 deleteManagedTemplate (UTCID01–UTCID05 in the test-case sheet).
const {
  start, stop, manager, copy, edited, builtin, publishManagedTemplate, retireManagedTemplate, deleteManagedTemplate, expectError, missingId,
  ManagedTemplateModel,
} = require('./helpers/templates');

beforeAll(start);
afterAll(stop);
const NEVER_PUBLISHED = 'Chỉ xóa mẫu chưa từng phát hành. Mẫu đã dùng phải ngừng sử dụng.';

test('UTCID01: a copy that was never published is deleted', async () => {
  const user = await manager();
  const draft = await copy(user);
  expect(await deleteManagedTemplate(draft.id, draft.revision)).toEqual({ id: draft.id });
  expect(await ManagedTemplateModel.exists({ _id: draft.id })).toBeNull();
});

test('UTCID02: a published template cannot be deleted', async () => {
  const record = await builtin('labor');
  await expectError(deleteManagedTemplate(record.id, record.revision), NEVER_PUBLISHED, 409);
});

test('UTCID03: a retired template cannot be deleted', async () => {
  const user = await manager();
  const draft = await edited(user);
  const published = await publishManagedTemplate(user.id, draft.id, draft.revision);
  const retired = await retireManagedTemplate(user.id, published.id, published.revision);
  await expectError(deleteManagedTemplate(retired.id, retired.revision), NEVER_PUBLISHED, 409);
});

test('UTCID04: a stale revision is rejected', async () => {
  const user = await manager();
  const draft = await edited(user);
  await expectError(deleteManagedTemplate(draft.id, draft.revision - 1), NEVER_PUBLISHED, 409);
  expect(await ManagedTemplateModel.exists({ _id: draft.id })).not.toBeNull();
});

test('UTCID05: an unknown template cannot be deleted', async () => {
  await expectError(deleteManagedTemplate(missingId(), 0), NEVER_PUBLISHED, 409);
});
