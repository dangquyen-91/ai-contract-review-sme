// Unit test cases for LEG-10 previewReparse (UTCID01–UTCID05 in the test-case sheet).
const {
  start, stop, manager, created, previewReparse, expectError, missingId, storage, LegalSourceModel, LegalKnowledgeChunkModel,
} = require('./helpers/legal');

beforeAll(start);
afterAll(stop);

test('UTCID01: re-reading the stored file of an untouched source changes nothing', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  const result = await previewReparse(String(source._id));
  expect(result).toMatchObject({ documentNumber: '99/2026/QH15', changes: { unchanged: 3, changed: 0, added: 0, removed: 0 }, checks: { documentNumber: { result: 'match' } } });
  expect(result.parts).toEqual([expect.objectContaining({ fileName: source.parts[0].fileName, chunkCount: 3 })]);
});

test('UTCID02: an article whose stored text differs from the file is reported as changed', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  await LegalKnowledgeChunkModel.updateOne({ legalSourceId: source._id, order: 1 }, { $set: { chunkText: 'Điều 2. Đối tượng áp dụng\nNội dung đã bị sửa tay.' } });
  expect((await previewReparse(String(source._id))).changes).toMatchObject({ unchanged: 2, changed: 1, changedRefs: ['Điều 2'] });
});

test('UTCID03: a part uploaded before files were stored cannot be re-read', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  await LegalSourceModel.updateOne({ _id: source._id }, { $unset: { 'parts.0.fileKey': '' } });
  await expectError(previewReparse(String(source._id)), 'Phần 0 được tải lên trước khi hệ thống lưu tệp gốc. Vui lòng thay nội dung bằng tệp mới.', 409);
});

test('UTCID04: a stored file that no longer matches its recorded hash is rejected', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  const record = await LegalSourceModel.findById(source._id).lean();
  storage.files.set(record.parts[0].fileKey, Buffer.from('Nội dung đã bị thay đổi'));
  await expectError(previewReparse(String(source._id)), 'Tệp đã lưu của phần 0 không còn khớp với bản đã ghi nhận.', 409);
});

test('UTCID05: an unknown source is not found', async () => {
  await expectError(previewReparse(missingId()), 'Không tìm thấy văn bản pháp luật.', 404);
});
