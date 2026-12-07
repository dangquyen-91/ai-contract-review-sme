// Unit test cases for DRF-12 exportDraft (UTCID01–UTCID05 in the test-case sheet).
const JSZip = require('jszip');
const {
  start, stop, business, personal, createDraft, generated, approved, decideDraft, exportDraft, expectError, account, actorOf,
} = require('./helpers/drafts');

beforeAll(start);
afterAll(stop);
const wordText = async (buffer) => (await JSZip.loadAsync(buffer)).file('word/document.xml').async('string');

test('UTCID01: a completed draft is exported as a Word file with its text', async () => {
  const { ownerActor } = await business();
  const done = await approved(ownerActor);
  const file = await exportDraft(ownerActor, done.id);
  expect(file).toMatchObject({ title: done.title, content: done.content, document: null, template: { code: 'service' } });
  expect(file.buffer.subarray(0, 2).toString()).toBe('PK');
  expect(await wordText(file.buffer)).toContain('Các bên phối hợp thực hiện');
});

test('UTCID02: a completed studio draft is exported from its document', async () => {
  const { ownerActor } = await business();
  const draft = await createDraft(ownerActor, { studio: true });
  const done = await decideDraft(ownerActor, draft.id, draft.revision, 'approve', '');
  const file = await exportDraft(ownerActor, done.id);
  expect(file.document).toBeTruthy();
  expect(await wordText(file.buffer)).toContain('HỢP ĐỒNG DỊCH VỤ');
});

test('UTCID03: a personal completed draft can be exported', async () => {
  const { actor } = await personal();
  const done = await approved(actor, { code: 'life_insurance' });
  expect((await exportDraft(actor, done.id)).buffer.length).toBeGreaterThan(0);
});

test('UTCID04: a draft that is not completed cannot be exported', async () => {
  const NOT_DONE = 'Cần hoàn tất bản nháp trước khi xuất hợp đồng.';
  const { ownerActor } = await business();
  await expectError(exportDraft(ownerActor, (await generated(ownerActor)).id), NOT_DONE, 409);
  const draft = await generated(ownerActor);
  const pending = await decideDraft(ownerActor, draft.id, draft.revision, 'submit', '');
  await expectError(exportDraft(ownerActor, pending.id), NOT_DONE, 409);
});

test('UTCID05: another Staff member cannot export the draft', async () => {
  const { staffActor, company } = await business();
  const done = await approved(staffActor);
  const colleague = await account('staff', company._id);
  await expectError(exportDraft(actorOf(colleague, company._id), done.id), 'Không tìm thấy bản nháp hợp đồng.', 404);
});
