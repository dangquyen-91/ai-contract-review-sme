// Unit test cases for DRF-04 getDraft (UTCID01–UTCID06 in the test-case sheet).
const {
  start, stop, business, personal, createDraft, getDraft, deleteDraft, expectError, missingId, account, actorOf,
} = require('./helpers/drafts');

beforeAll(start);
afterAll(stop);
const NOT_FOUND = 'Không tìm thấy bản nháp hợp đồng.';

test('UTCID01: the author gets the full draft with its template, values and company', async () => {
  const { staffActor, staff } = await business();
  const created = await createDraft(staffActor);
  const draft = await getDraft(staffActor, created.id);
  expect(draft).toMatchObject({
    id: created.id, status: 'draft', revision: 0, createdBy: staff.id, ourParty: 'provider', content: '', notes: [], legalSourceIds: [],
    template: { code: 'service' }, input: { partnerName: 'Nguyễn Văn Kiểm Thử' }, organization: { name: 'Công ty TNHH Minh Tâm' },
  });
});

test('UTCID02: the Owner can open a draft written by a Staff member', async () => {
  const { ownerActor, staffActor } = await business();
  const created = await createDraft(staffActor);
  await expect(getDraft(ownerActor, created.id)).resolves.toMatchObject({ id: created.id });
});

test('UTCID03: another Staff member of the company cannot open the draft', async () => {
  const { staffActor, company } = await business();
  const created = await createDraft(staffActor);
  const colleague = await account('staff', company._id);
  await expectError(getDraft(actorOf(colleague, company._id), created.id), NOT_FOUND, 404);
});

test('UTCID04: drafts of other companies and other personal accounts are not found', async () => {
  const { ownerActor } = await business();
  const created = await createDraft(ownerActor);
  await expectError(getDraft((await business()).ownerActor, created.id), NOT_FOUND, 404);
  const mine = await personal();
  const personalDraft = await createDraft(mine.actor, { code: 'life_insurance' });
  await expectError(getDraft((await personal()).actor, personalDraft.id), NOT_FOUND, 404);
});

test('UTCID05: a deleted draft is not found', async () => {
  const { ownerActor } = await business();
  const created = await createDraft(ownerActor);
  await deleteDraft(ownerActor, created.id, created.revision);
  await expectError(getDraft(ownerActor, created.id), NOT_FOUND, 404);
});

test('UTCID06: an unknown draft is not found', async () => {
  const { ownerActor } = await business();
  await expectError(getDraft(ownerActor, missingId()), NOT_FOUND, 404);
});
