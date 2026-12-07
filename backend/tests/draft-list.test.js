// Unit test cases for DRF-02 listDrafts (UTCID01–UTCID06 in the test-case sheet).
const {
  start, stop, business, personal, createDraft, listDrafts, pinDraft, deleteDraft, ContractDraftModel,
} = require('./helpers/drafts');

beforeAll(start);
afterAll(stop);
const DAY = 24 * 60 * 60 * 1000;
const titles = (page) => page.items.map((item) => item.title);
const age = (draft, days) => ContractDraftModel.updateOne({ _id: draft.id }, { $set: { updatedAt: new Date(Date.now() - days * DAY) } }, { timestamps: false });

test('UTCID01: drafts are listed pinned first, then most recently updated', async () => {
  const { ownerActor } = await business();
  const oldest = await createDraft(ownerActor, { title: 'Bản cũ nhất' });
  const middle = await createDraft(ownerActor, { title: 'Bản giữa' });
  const newest = await createDraft(ownerActor, { title: 'Bản mới nhất' });
  await age(oldest, 3); await age(middle, 2); await age(newest, 1);
  await pinDraft(ownerActor, oldest.id, true);
  const page = await listDrafts(ownerActor, 1);
  expect(titles(page)).toEqual(['Bản cũ nhất', 'Bản mới nhất', 'Bản giữa']);
  expect(page.items[0]).toMatchObject({ templateCode: 'service', status: 'draft', revision: 0, contractId: null });
  expect(page.items[0].pinnedAt).toBeInstanceOf(Date);
  expect(page).toMatchObject({ total: 3, page: 1, pages: 1 });
});

test('UTCID02: Staff see only their own drafts while the Owner sees every draft of the company', async () => {
  const { ownerActor, staffActor } = await business();
  await createDraft(ownerActor, { title: 'Bản của chủ' });
  await createDraft(staffActor, { title: 'Bản của nhân viên' });
  expect(titles(await listDrafts(staffActor, 1))).toEqual(['Bản của nhân viên']);
  expect(titles(await listDrafts(ownerActor, 1)).sort()).toEqual(['Bản của chủ', 'Bản của nhân viên']);
});

test('UTCID03: drafts of other companies and personal accounts are not listed', async () => {
  const mine = await business();
  const other = await business();
  const { actor } = await personal();
  await createDraft(other.ownerActor, { title: 'Bản công ty khác' });
  await createDraft(actor, { code: 'life_insurance', title: 'Bản cá nhân' });
  expect((await listDrafts(mine.ownerActor, 1)).items).toEqual([]);
  expect(titles(await listDrafts(actor, 1))).toEqual(['Bản cá nhân']);
});

test('UTCID04: deleted drafts are not listed', async () => {
  const { ownerActor } = await business();
  const kept = await createDraft(ownerActor, { title: 'Bản giữ lại' });
  const removed = await createDraft(ownerActor, { title: 'Bản đã xóa' });
  await deleteDraft(ownerActor, removed.id, removed.revision);
  expect(titles(await listDrafts(ownerActor, 1))).toEqual([kept.title]);
});

test('UTCID05: 21 drafts fill one page of 20 and a second page of 1', async () => {
  const { ownerActor } = await business();
  for (let i = 0; i < 21; i++) await createDraft(ownerActor, { title: `Bản số ${i + 1}` });
  expect((await listDrafts(ownerActor, 1)).items).toHaveLength(20);
  expect(await listDrafts(ownerActor, 2)).toMatchObject({ total: 21, page: 2, pages: 2, items: [expect.anything()] });
});

test('UTCID06: an account without drafts has one empty page', async () => {
  const { staffActor } = await business();
  expect(await listDrafts(staffActor, 1)).toEqual({ items: [], total: 0, page: 1, pages: 1 });
});
