// Unit test cases for DRF-07 openStudio (UTCID01–UTCID06 in the test-case sheet).
const {
  start, stop, business, createDraft, generated, approved, openStudio, expectError, missingId, stored,
} = require('./helpers/drafts');

beforeAll(start);
afterAll(stop);

test('UTCID01: a draft without text opens in the studio built from the template and its values', async () => {
  const { ownerActor } = await business();
  const draft = await createDraft(ownerActor);
  const opened = await openStudio(ownerActor, draft.id, draft.revision);
  expect(opened.revision).toBe(1);
  expect(opened.document).toBeTruthy();
  expect(opened.content).toContain('Nguyễn Văn Kiểm Thử');
  expect((await stored(draft)).documentJson).toBeTruthy();
});

test('UTCID02: a draft with generated text opens in the studio keeping that text', async () => {
  const { ownerActor } = await business();
  const draft = await generated(ownerActor);
  const opened = await openStudio(ownerActor, draft.id, draft.revision);
  expect(opened.content).toContain('Các bên phối hợp thực hiện và thông báo bằng văn bản');
  expect(opened.revision).toBe(draft.revision + 1);
});

test('UTCID03: a draft already in the studio is returned unchanged', async () => {
  const { ownerActor } = await business();
  const draft = await createDraft(ownerActor, { studio: true });
  const opened = await openStudio(ownerActor, draft.id, draft.revision);
  expect(opened).toMatchObject({ revision: draft.revision, content: draft.content });
});

test('UTCID04: a completed draft is shown in the studio without being saved', async () => {
  const { ownerActor } = await business();
  const done = await approved(ownerActor);
  const opened = await openStudio(ownerActor, done.id, done.revision);
  expect(opened.document).toBeTruthy();
  expect(opened.revision).toBe(done.revision);
  expect((await stored(done)).documentJson).toBeFalsy();
});

test('UTCID05: a stale revision is rejected', async () => {
  const { ownerActor } = await business();
  const draft = await createDraft(ownerActor);
  await expectError(openStudio(ownerActor, draft.id, draft.revision + 1), 'Bản nháp đã thay đổi. Vui lòng tải lại.', 409);
});

test('UTCID06: an unknown draft is not found', async () => {
  const { ownerActor } = await business();
  await expectError(openStudio(ownerActor, missingId(), 0), 'Không tìm thấy bản nháp hợp đồng.', 404);
});
