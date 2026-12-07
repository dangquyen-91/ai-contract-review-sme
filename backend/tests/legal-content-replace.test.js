// Unit test cases for LEG-12 applyContentReplacement (UTCID01–UTCID07 in the test-case sheet).
const {
  start, stop, manager, created, applyContentReplacement, lawText, txt, ARTICLES, expectError, missingId, chunksOf, eventsOf, mongoose,
  LegalSourceModel, LegalKnowledgeChunkModel,
} = require('./helpers/legal');
const { RiskFindingModel } = require('../dist/models/riskFinding.model');

beforeAll(start);
afterAll(stop);
const NEW_TEXT = [ARTICLES[0], ARTICLES[1]];
const replace = (actor, source, text, input) => applyContentReplacement(String(source._id), actor, txt(text), input);

test('UTCID01: a new file replaces the content and drops the missing article; the old part is kept as history', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  const result = await replace(actor, source, lawText({ title: 'BẢN THAY THẾ', articles: NEW_TEXT }));
  expect(result.changes).toMatchObject({ unchanged: 2, changed: 0, added: 0, removed: 1, removedRefs: ['Điều 3'] });
  expect(result.parts).toHaveLength(1);
  expect(result.previousParts).toEqual([expect.objectContaining({ fileName: source.parts[0].fileName, replacedAt: expect.any(Date) })]);
  expect((await chunksOf(source._id)).map((chunk) => chunk.articleTitle)).toEqual(['Phạm vi điều chỉnh', 'Đối tượng áp dụng']);
  expect((await eventsOf(source._id)).at(-1)).toMatchObject({ action: 'content_replaced', details: { previousFiles: [{ fileName: source.parts[0].fileName }] } });
});

test('UTCID02: citations of removed articles are counted', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  const removed = await LegalKnowledgeChunkModel.findOne({ legalSourceId: source._id, order: 2 });
  // A stored finding that cites the article about to be removed.
  await RiskFindingModel.collection.insertOne({ citations: [{ legalKnowledgeChunkId: removed._id, relevanceScore: 0.8 }] });
  const result = await replace(actor, source, lawText({ title: 'BẢN THAY CÓ TRÍCH DẪN', articles: NEW_TEXT }));
  expect(result.changes.removedCitations).toBe(1);
});

test('UTCID03: the stored file itself cannot be used as a replacement', async () => {
  const { actor } = await manager();
  const text = lawText({ title: 'TỆP GIỐNG HỆT' });
  const source = await created(actor, { text });
  await expectError(replace(actor, source, text), 'Tệp này giống hệt tệp đã lưu. Vui lòng dùng chức năng Phân tích lại.', 409);
});

test('UTCID04: a file stored for another source is rejected', async () => {
  const { actor } = await manager();
  const other = await created(actor, { text: lawText({ title: 'TỆP CỦA NGUỒN KHÁC' }) });
  const source = await created(actor);
  await expectError(replace(actor, source, lawText({ title: 'TỆP CỦA NGUỒN KHÁC' })), `Tệp này đã được tải lên cho văn bản "${other.title}".`, 409);
});

test('UTCID05: a file numbered as another document is rejected', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  await expectError(replace(actor, source, lawText({ number: '12/2020/QH14', title: 'BẢN SỐ KHÁC' })),
    'The file is numbered 12/2020/QH14, but the legal source is 99/2026/QH15', 400);
});

test('UTCID06: a consolidated text can be set together with its amending documents', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  await expectError(replace(actor, source, lawText({ title: 'BẢN HỢP NHẤT LỖI' }), { consolidatedThrough: ['20/2027/QH15'] }),
    'consolidatedThrough requires textKind "consolidated"', 400);
  const result = await replace(actor, source, lawText({ title: 'BẢN HỢP NHẤT' }), { textKind: 'consolidated', consolidatedThrough: ['20/2027/QH15'] });
  expect(result).toMatchObject({ textKind: 'consolidated', consolidatedThrough: ['20/2027/QH15'] });
});

test('UTCID07: an unknown source is not found', async () => {
  const { actor } = await manager();
  await expectError(applyContentReplacement(missingId(), actor, txt(lawText({ title: 'KHÔNG NGUỒN' }))), 'Không tìm thấy văn bản pháp luật.', 404);
  expect(await LegalSourceModel.countDocuments({ title: 'KHÔNG NGUỒN' })).toBe(0);
});
