// Unit test cases for LEG-03 listLegalSources (UTCID01–UTCID04 in the test-case sheet).
const {
  start, stop, manager, created, listLegalSources, embedAll, EMBEDDING_DIMENSIONS, LegalKnowledgeChunkModel, LegalSourceModel,
} = require('./helpers/legal');

beforeAll(start);
afterAll(stop);
const find = (list, source) => list.find((item) => String(item._id) === String(source._id));

test('UTCID01: an empty library gives an empty list', async () => {
  expect(await listLegalSources()).toEqual([]);
});

test('UTCID02: sources are listed newest first with their article count', async () => {
  const { actor } = await manager();
  const older = await created(actor);
  const newer = await created(actor);
  await LegalSourceModel.updateOne({ _id: older._id }, { $set: { createdAt: new Date(Date.now() - 60_000) } }, { timestamps: false });
  const list = await listLegalSources();
  expect(list.map((item) => String(item._id)).slice(0, 2)).toEqual([String(newer._id), String(older._id)]);
  expect(find(list, newer)).toMatchObject({ chunkCount: 3, outdatedEmbeddingCount: 0, parts: [{ hasFile: true, chunkCount: 3 }] });
});

test('UTCID03: articles embedded with an older model are counted as outdated', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  await embedAll(source._id);
  await LegalKnowledgeChunkModel.updateOne({ legalSourceId: source._id, order: 0 }, { $set: { embeddingModel: 'old-model@768', embedding: Array(EMBEDDING_DIMENSIONS).fill(0.02) } });
  expect(find(await listLegalSources(), source)).toMatchObject({ chunkCount: 3, outdatedEmbeddingCount: 1 });
});

test('UTCID04: sources of the catalog are marked as such', async () => {
  const { actor } = await manager();
  const catalog = await created(actor, { input: { code: 'decree_145_2020', documentNumber: undefined } });
  const custom = await created(actor);
  const list = await listLegalSources();
  expect(find(list, catalog).inCatalog).toBe(true);
  expect(find(list, custom).inCatalog).toBe(false);
});
