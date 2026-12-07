// Unit test cases for DRF-15 copyToLatestTemplate (UTCID01–UTCID06 in the test-case sheet).
const {
  start, stop, business, createDraft, approved, copyToLatestTemplate, expectError, account, actorOf, stored,
} = require('./helpers/drafts');
const { ManagedTemplateModel } = require('../dist/models/managedTemplate.model');

beforeAll(start);
afterAll(stop);
const copy = (actor, draft, revision = draft.revision) => copyToLatestTemplate(actor, draft.id, revision);

test('UTCID01: a draft is copied onto the published template with the same values and party', async () => {
  const { ownerActor } = await business();
  const done = await approved(ownerActor);
  const copied = await copy(ownerActor, done);
  expect(copied).toMatchObject({
    title: `${done.title} (mẫu v${done.templateVersion})`, status: 'draft', revision: 0, ourParty: done.ourParty,
    templateCode: 'service', templateVersion: done.templateVersion, input: done.input, content: '', document: null,
  });
  expect(copied.id).not.toBe(done.id);
  expect(await stored(done)).toMatchObject({ status: 'approved', revision: done.revision });
});

test('UTCID02: a studio draft is copied as a studio draft', async () => {
  const { ownerActor } = await business();
  const draft = await createDraft(ownerActor, { studio: true });
  const copied = await copy(ownerActor, draft);
  expect(copied.document).toBeTruthy();
  expect(copied.content).toContain('HỢP ĐỒNG DỊCH VỤ');
});

test('UTCID03: a title of 200 characters is cut to 180 before the version is added', async () => {
  const { ownerActor } = await business();
  const draft = await createDraft(ownerActor, { title: 'T'.repeat(200) });
  const copied = await copy(ownerActor, draft);
  expect(copied.title).toBe(`${'T'.repeat(180)} (mẫu v${draft.templateVersion})`);
});

test('UTCID04: a stale revision is rejected', async () => {
  const { ownerActor } = await business();
  const draft = await createDraft(ownerActor);
  await expectError(copy(ownerActor, draft, 2), 'Bản nháp đã thay đổi. Vui lòng tải lại.', 409);
});

test('UTCID05: a draft whose template was retired cannot be copied', async () => {
  const { ownerActor } = await business();
  const draft = await createDraft(ownerActor, { code: 'office_lease' });
  await ManagedTemplateModel.updateOne({ _id: draft.template.id }, { $set: { status: 'retired' } });
  try {
    await expectError(copy(ownerActor, draft), 'Mẫu chưa phát hành hoặc đã ngừng sử dụng. Hãy chọn mẫu khác.', 409);
  } finally {
    await ManagedTemplateModel.updateOne({ _id: draft.template.id }, { $set: { status: 'published' } });
  }
});

test('UTCID06: another Staff member cannot copy the draft', async () => {
  const { staffActor, company } = await business();
  const draft = await createDraft(staffActor);
  const colleague = await account('staff', company._id);
  await expectError(copy(actorOf(colleague, company._id), draft), 'Không tìm thấy bản nháp hợp đồng.', 404);
});
