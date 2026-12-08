// Unit test cases for DRF-16 pinDraft (UTCID01–UTCID05 in the test-case sheet).
const {
  start, stop, business, createDraft, pinDraft, listDrafts, expectError, missingId, stored,
} = require('./helpers/drafts');

beforeAll(start);
afterAll(stop);

test('UTCID01: a pinned draft gets a pin time and is listed first', async () => {
  const { ownerActor } = await business();
  const older = await createDraft(ownerActor, { title: 'Bản cũ' });
  await createDraft(ownerActor, { title: 'Bản mới' });
  const pinned = await pinDraft(ownerActor, older.id, true);
  expect(pinned.pinnedAt).toBeInstanceOf(Date);
  expect((await listDrafts(ownerActor, 1)).items[0].title).toBe('Bản cũ');
});

test('UTCID02: unpinning clears the pin time', async () => {
  const { ownerActor } = await business();
  const draft = await createDraft(ownerActor);
  await pinDraft(ownerActor, draft.id, true);
  expect((await pinDraft(ownerActor, draft.id, false)).pinnedAt).toBeNull();
});

test('UTCID03: pinning a draft that is already pinned keeps its first pin time', async () => {
  const { ownerActor } = await business();
  const draft = await createDraft(ownerActor);
  const first = await pinDraft(ownerActor, draft.id, true);
  const again = await pinDraft(ownerActor, draft.id, true);
  expect(again.pinnedAt).toEqual(first.pinnedAt);
});

test('UTCID04: pinning changes neither the revision nor the last update time', async () => {
  const { ownerActor } = await business();
  const draft = await createDraft(ownerActor);
  const before = await stored(draft);
  await pinDraft(ownerActor, draft.id, true);
  const after = await stored(draft);
  expect(after.revision).toBe(before.revision);
  expect(after.updatedAt).toEqual(before.updatedAt);
});

test('UTCID05: an unknown draft or a draft of another company cannot be pinned', async () => {
  const { ownerActor } = await business();
  await expectError(pinDraft(ownerActor, missingId(), true), 'Không tìm thấy bản nháp hợp đồng.', 404);
  const other = await createDraft((await business()).ownerActor);
  await expectError(pinDraft(ownerActor, other.id, true), 'Không tìm thấy bản nháp hợp đồng.', 404);
});
