// Unit test cases for LEG-06 resumeLegalIngestion (UTCID01–UTCID06 in the test-case sheet).
const {
  start, stop, manager, created, resumeLegalIngestion, embedAll, expectError, missingId, eventsOf, worker, llm,
  LegalSourceModel, LegalKnowledgeChunkModel, LEGAL_EMBEDDING_MODEL, EMBEDDING_DIMENSIONS,
} = require('./helpers/legal');

beforeAll(start);
afterAll(stop);
beforeEach(() => worker.isLegalIngestionJobAlive.mockResolvedValue(false));
/** A stored source; the queue calls made while creating it are forgotten. */
const fresh = async (actor) => {
  const source = await created(actor);
  worker.queueLegalIngestion.mockClear();
  return source;
};
const resume = (actor, source) => resumeLegalIngestion(String(source._id), actor);
const setIngestion = (source, ingestion) => LegalSourceModel.updateOne({ _id: source._id }, { $set: { ingestion } });

test('UTCID01: a failed ingestion with articles left to embed is queued again and recorded', async () => {
  const { actor } = await manager();
  const source = await fresh(actor);
  await setIngestion(source, { status: 'failed', totalChunks: 3, embeddedChunks: 1, error: 'Quota exceeded' });
  await resume(actor, source);
  expect(worker.queueLegalIngestion).toHaveBeenCalledWith(String(source._id));
  expect((await eventsOf(source._id)).at(-1)).toMatchObject({ action: 'ingestion_resumed', details: { pendingChunks: 3, previousStatus: 'failed' } });
});

test('UTCID02: a source whose articles are all embedded is marked completed and not queued', async () => {
  const { actor } = await manager();
  const source = await fresh(actor);
  await embedAll(source._id);
  await expectError(resume(actor, source), 'Văn bản pháp luật này đã được xử lý xong.', 409);
  expect((await LegalSourceModel.findById(source._id).lean()).ingestion).toMatchObject({ status: 'completed', totalChunks: 3, embeddedChunks: 3 });
  expect(worker.queueLegalIngestion).not.toHaveBeenCalled();
});

test('UTCID03: a source still being processed by a live job is not queued twice', async () => {
  const { actor } = await manager();
  const source = await fresh(actor);
  await setIngestion(source, { status: 'running', totalChunks: 3, embeddedChunks: 1, jobId: 'job-1' });
  worker.isLegalIngestionJobAlive.mockResolvedValue(true);
  await expectError(resume(actor, source), 'Văn bản pháp luật đang được xử lý.', 409);
  expect(worker.queueLegalIngestion).not.toHaveBeenCalled();
});

test('UTCID04: a running ingestion whose job died is queued again', async () => {
  const { actor } = await manager();
  const source = await fresh(actor);
  await setIngestion(source, { status: 'running', totalChunks: 3, embeddedChunks: 1, jobId: 'job-dead' });
  await resume(actor, source);
  expect(worker.queueLegalIngestion).toHaveBeenCalledTimes(1);
});

test('UTCID05: a source without ingestion state gets one counting the articles already embedded', async () => {
  const { actor } = await manager();
  const source = await fresh(actor);
  await LegalSourceModel.updateOne({ _id: source._id }, { $unset: { ingestion: '' } });
  await LegalKnowledgeChunkModel.updateOne({ legalSourceId: source._id, order: 0 }, { $set: { embedding: Array(EMBEDDING_DIMENSIONS).fill(0.01), embeddingModel: LEGAL_EMBEDDING_MODEL } });
  const result = await resume(actor, source);
  expect(result.ingestion).toMatchObject({ status: 'queued', totalChunks: 3, embeddedChunks: 1 });
});

test('UTCID06: an unknown source or a missing AI service is rejected', async () => {
  const { actor } = await manager();
  await expectError(resumeLegalIngestion(missingId(), actor), 'Không tìm thấy văn bản pháp luật.', 404);
  const source = await fresh(actor);
  llm.isLlmConfigured = false;
  try {
    await expectError(resume(actor, source), 'Dịch vụ AI chưa được cấu hình.', 400);
  } finally {
    llm.isLlmConfigured = true;
  }
});
