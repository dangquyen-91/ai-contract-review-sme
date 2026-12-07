// Unit test cases for DRF-13 publishDraft (UTCID01–UTCID07 in the test-case sheet).
const {
  start, stop, business, personal, generated, approved, publishDraft, expectError, storage, stored, UserModel,
  ContractModel, ContractVersionModel, ContractDraftModel,
} = require('./helpers/drafts');

beforeAll(start);
afterAll(stop);
const NOT_READY = 'Vui lòng hoàn tất và tải lại bản nháp trước khi chuyển sang rà soát.';

test('UTCID01: a completed draft becomes a contract ready for review', async () => {
  const { ownerActor, company, owner } = await business();
  const done = await approved(ownerActor);
  const { contractId } = await publishDraft(ownerActor, done.id, done.revision);
  expect(await ContractModel.findById(contractId).lean()).toMatchObject({
    ownerType: 'organization', title: done.title, type: 'service', ourParty: 'provider',
    classification: { status: 'completed', outcome: 'supported', type: 'service', source: 'user' },
  });
  const version = await ContractVersionModel.findOne({ contractId }).select('+extractedText');
  expect(version).toMatchObject({ versionNumber: 1, extractionStatus: 'completed', extractedText: done.content, fileName: `hop-dong-service-${done.id}.docx`, extractionQuality: { pageCount: 6 } });
  expect(String(version.createdBy)).toBe(owner.id);
  expect(storage.uploadContractFile).toHaveBeenCalledWith(expect.any(Buffer), company.id, `hop-dong-service-${done.id}.docx`);
  expect(await stored(done)).toMatchObject({ revision: done.revision + 1 });
  expect(String((await stored(done)).contractId)).toBe(contractId);
});

test('UTCID02: publishing again returns the same contract without a second file', async () => {
  const { ownerActor } = await business();
  const done = await approved(ownerActor);
  const first = await publishDraft(ownerActor, done.id, done.revision);
  storage.uploadContractFile.mockClear();
  expect(await publishDraft(ownerActor, done.id, done.revision)).toEqual(first);
  expect(storage.uploadContractFile).not.toHaveBeenCalled();
});

test('UTCID03: a personal draft cannot be sent to review', async () => {
  const { actor } = await personal();
  const done = await approved(actor, { code: 'life_insurance' });
  await expectError(publishDraft(actor, done.id, done.revision), 'Cần thiết lập không gian làm việc trước khi chuyển sang rà soát.', 403);
});

test('UTCID04: a draft that is not completed cannot be sent to review', async () => {
  const { ownerActor } = await business();
  const draft = await generated(ownerActor);
  await expectError(publishDraft(ownerActor, draft.id, draft.revision), NOT_READY, 409);
});

test('UTCID05: a stale revision is rejected', async () => {
  const { ownerActor } = await business();
  const done = await approved(ownerActor);
  await expectError(publishDraft(ownerActor, done.id, done.revision - 1), NOT_READY, 409);
});

test('UTCID06: a rental draft can be downloaded but not sent to review', async () => {
  const { ownerActor } = await business();
  const done = await approved(ownerActor);
  await ContractDraftModel.updateOne({ _id: done.id }, { $set: { templateCode: 'rental' } });
  await expectError(publishDraft(ownerActor, done.id, done.revision), 'Mẫu thuê nhà hỗ trợ soạn và tải Word/PDF; chưa hỗ trợ chuyển sang rà soát.', 400);
});

test('UTCID07: when access is lost after the upload, the uploaded file is deleted and no contract is created', async () => {
  const { ownerActor, owner } = await business();
  const done = await approved(ownerActor);
  storage.uploadContractFile.mockImplementationOnce(async (_buffer, orgId, name) => {
    await UserModel.updateOne({ _id: owner._id }, { $set: { isActive: false } });
    return { key: `contracts/${orgId}/${name}`, resourceType: 'raw', deliveryType: 'private', format: 'docx' };
  });
  storage.deleteContractFile.mockClear();
  await expectError(publishDraft(ownerActor, done.id, done.revision), 'Quyền truy cập tổ chức đã thay đổi.', 403);
  expect(storage.deleteContractFile).toHaveBeenCalledWith(expect.objectContaining({ key: `contracts/${ownerActor.orgId}/hop-dong-service-${done.id}.docx` }));
  expect(await ContractModel.countDocuments({ orgId: ownerActor.orgId })).toBe(0);
});
