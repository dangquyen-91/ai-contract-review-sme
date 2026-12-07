// Unit test cases for DRF-06 deleteDraft (UTCID01–UTCID06 in the test-case sheet).
const {
  start, stop, business, createDraft, approved, deleteDraft, pinDraft, expectError, stored, account, actorOf, ContractDraftModel,
} = require('./helpers/drafts');

beforeAll(start);
afterAll(stop);
const CANNOT = 'Chỉ xóa bản nháp chưa gửi duyệt, không đang xử lý AI và chưa thay đổi. Hãy làm mới danh sách rồi thử lại.';
const lockAt = (draft, ms) => ContractDraftModel.updateOne({ _id: draft.id }, { $set: { generationStartedAt: new Date(Date.now() - ms) } });

test('UTCID01: a draft is deleted, unpinned and its revision raised', async () => {
  const { ownerActor, owner } = await business();
  const draft = await createDraft(ownerActor);
  const pinned = await pinDraft(ownerActor, draft.id, true);
  expect(await deleteDraft(ownerActor, draft.id, pinned.revision)).toEqual({ id: draft.id });
  const row = await stored(draft);
  expect(row).toMatchObject({ revision: 1, pinnedAt: null });
  expect(row.deletedAt).toBeInstanceOf(Date);
  expect(String(row.deletedBy)).toBe(owner.id);
});

test('UTCID02: a stale revision is rejected', async () => {
  const { ownerActor } = await business();
  const draft = await createDraft(ownerActor);
  await expectError(deleteDraft(ownerActor, draft.id, draft.revision + 1), CANNOT, 409);
});

test('UTCID03: a completed draft cannot be deleted', async () => {
  const { ownerActor } = await business();
  const done = await approved(ownerActor);
  await expectError(deleteDraft(ownerActor, done.id, done.revision), CANNOT, 409);
});

test('UTCID04: a draft that AI started on less than 2 minutes ago cannot be deleted', async () => {
  const { ownerActor } = await business();
  const draft = await createDraft(ownerActor);
  await lockAt(draft, 119_000);
  await expectError(deleteDraft(ownerActor, draft.id, draft.revision), CANNOT, 409);
});

test('UTCID05: an AI lock older than 2 minutes no longer blocks the deletion', async () => {
  const { ownerActor } = await business();
  const draft = await createDraft(ownerActor);
  await lockAt(draft, 121_000);
  await expect(deleteDraft(ownerActor, draft.id, draft.revision)).resolves.toEqual({ id: draft.id });
});

test('UTCID06: another Staff member cannot delete the draft', async () => {
  const { staffActor, company } = await business();
  const draft = await createDraft(staffActor);
  const colleague = await account('staff', company._id);
  await expectError(deleteDraft(actorOf(colleague, company._id), draft.id, draft.revision), 'Không tìm thấy bản nháp hợp đồng.', 404);
  expect((await stored(draft)).deletedAt).toBeNull();
});
