// Unit test cases for LEG-04 getLegalSource (UTCID01–UTCID04 in the test-case sheet).
const {
  start, stop, manager, created, getLegalSource, updateLegalSource, embedAll, expectError, missingId, EMBEDDING_DIMENSIONS,
  LegalKnowledgeChunkModel, UserModel,
} = require('./helpers/legal');

beforeAll(start);
afterAll(stop);

test('UTCID01: a source is returned with its parts, article count and the people who changed it', async () => {
  const { actor, user } = await manager();
  const source = await created(actor);
  const other = await manager();
  await updateLegalSource(String(source._id), other.actor, { title: 'Luật Thử nghiệm sửa đổi' });
  const result = await getLegalSource(String(source._id));
  expect(result).toMatchObject({
    code: source.code, title: 'Luật Thử nghiệm sửa đổi', chunkCount: 3, outdatedEmbeddingCount: 0,
    createdBy: { id: user.id, name: 'Quản lý Pháp lý' }, updatedBy: { id: other.user.id },
    parts: [{ fileName: source.parts[0].fileName, hasFile: true, fileSize: source.parts[0].fileSize }], previousParts: [],
  });
  expect(result.parts[0]).not.toHaveProperty('fileKey');
});

test('UTCID02: articles embedded with an older model are counted', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  await embedAll(source._id);
  await LegalKnowledgeChunkModel.updateMany({ legalSourceId: source._id }, { $set: { embeddingModel: 'old-model@768', embedding: Array(EMBEDDING_DIMENSIONS).fill(0.03) } });
  expect((await getLegalSource(String(source._id))).outdatedEmbeddingCount).toBe(3);
});

test('UTCID03: a creator whose account was deleted is shown by ID only', async () => {
  const { actor, user } = await manager();
  const source = await created(actor);
  await UserModel.deleteOne({ _id: user._id });
  expect((await getLegalSource(String(source._id))).createdBy).toEqual({ id: user.id, name: null, email: null });
});

test('UTCID04: an unknown source is not found', async () => {
  await expectError(getLegalSource(missingId()), 'Không tìm thấy văn bản pháp luật.', 404);
});
