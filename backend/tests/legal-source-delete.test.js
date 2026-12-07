// Unit test cases for LEG-07 deleteLegalSource (UTCID01–UTCID04 in the test-case sheet).
const {
  start, stop, manager, created, createLegalSource, deleteLegalSource, sourceInput, lawText, txt, ARTICLES, OFFICIAL, expectError, missingId,
  eventsOf, storage, LegalSourceModel, LegalKnowledgeChunkModel,
} = require('./helpers/legal');

beforeAll(start);
afterAll(stop);

test('UTCID01: the source, its articles and its stored file are deleted and the deletion is recorded', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  storage.deleteContractFile.mockClear();
  await deleteLegalSource(String(source._id), actor);
  expect(await LegalSourceModel.exists({ _id: source._id })).toBeNull();
  expect(await LegalKnowledgeChunkModel.countDocuments({ legalSourceId: source._id })).toBe(0);
  expect(storage.deleteContractFile).toHaveBeenCalledTimes(1);
  expect((await eventsOf(source._id)).at(-1)).toMatchObject({ action: 'deleted', details: { chunkCount: 3, documentNumber: '99/2026/QH15' } });
});

test('UTCID02: a stored reference file is deleted too', async () => {
  const { actor } = await manager();
  const changed = ARTICLES.map(([title, body], i) => (i === 1 ? [title, 'Áp dụng khác với bản chính.'] : [title, body]));
  const source = await createLegalSource({
    input: sourceInput({ origin: { publisher: 'other', url: 'https://example.vn/luat' }, referenceOrigin: OFFICIAL, acknowledgeDifferences: true }),
    file: txt(lawText({ title: 'LUẬT XÓA CÓ THAM CHIẾU' })), referenceFile: txt(lawText({ title: 'THAM CHIẾU XÓA', articles: changed })), actor,
  });
  storage.deleteContractFile.mockClear();
  await deleteLegalSource(String(source._id), actor);
  expect(storage.deleteContractFile).toHaveBeenCalledTimes(2);
});

test('UTCID03: a storage failure does not stop the deletion', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  storage.deleteContractFile.mockRejectedValueOnce(new Error('Cloud storage is down'));
  await expect(deleteLegalSource(String(source._id), actor)).resolves.toBeUndefined();
  expect(await LegalSourceModel.exists({ _id: source._id })).toBeNull();
});

test('UTCID04: an unknown source is not found', async () => {
  const { actor } = await manager();
  await expectError(deleteLegalSource(missingId(), actor), 'Không tìm thấy văn bản pháp luật.', 404);
});
