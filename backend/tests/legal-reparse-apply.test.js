// Unit test cases for LEG-11 applyReparse (UTCID01–UTCID05 in the test-case sheet).
const {
  start, stop, manager, created, applyReparse, embedAll, expectError, missingId, chunksOf, eventsOf, worker, llm,
  LegalSourceModel, LegalKnowledgeChunkModel,
} = require('./helpers/legal');

beforeAll(start);
afterAll(stop);
const reparse = (actor, source) => applyReparse(String(source._id), actor);

test('UTCID01: an article edited by hand is restored from the stored file and embedded again', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  await embedAll(source._id);
  await LegalKnowledgeChunkModel.updateOne({ legalSourceId: source._id, order: 1 }, { $set: { chunkText: 'Điều 2. Đối tượng áp dụng\nNội dung đã bị sửa tay.' } });
  worker.queueLegalIngestion.mockClear();
  const result = await reparse(actor, source);
  expect(result.changes).toMatchObject({ unchanged: 2, changed: 1, changedRefs: ['Điều 2'] });
  const chunks = await chunksOf(source._id);
  expect(chunks[1].chunkText).toContain('Luật này áp dụng đối với doanh nghiệp');
  expect(chunks[1].embedding).toBeUndefined();
  expect(chunks[0].embedding).toBeDefined();
  expect(worker.queueLegalIngestion).toHaveBeenCalledWith(String(source._id));
  expect((await eventsOf(source._id)).at(-1)).toMatchObject({ action: 'reparsed', details: { parts: 1, changes: { changed: 1 } } });
});

test('UTCID02: a source already up to date is not queued and its counters are completed', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  await embedAll(source._id);
  worker.queueLegalIngestion.mockClear();
  const result = await reparse(actor, source);
  expect(result.changes).toMatchObject({ unchanged: 3, changed: 0 });
  expect(result.ingestion).toMatchObject({ totalChunks: 3, embeddedChunks: 3 });
  expect(worker.queueLegalIngestion).not.toHaveBeenCalled();
});

test('UTCID03: a part without a stored file cannot be re-read', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  await LegalSourceModel.updateOne({ _id: source._id }, { $unset: { 'parts.0.mimeType': '' } });
  await expectError(reparse(actor, source), 'Phần 0 được tải lên trước khi hệ thống lưu tệp gốc. Vui lòng thay nội dung bằng tệp mới.', 409);
});

test('UTCID04: without the AI service nothing is changed', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  llm.isLlmConfigured = false;
  try {
    await expectError(reparse(actor, source), 'Dịch vụ AI chưa được cấu hình.', 400);
  } finally {
    llm.isLlmConfigured = true;
  }
});

test('UTCID05: an unknown source is not found', async () => {
  const { actor } = await manager();
  await expectError(applyReparse(missingId(), actor), 'Không tìm thấy văn bản pháp luật.', 404);
});
