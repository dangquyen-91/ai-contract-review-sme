// Unit test cases for DRF-20 previewStudioLaw (UTCID01–UTCID05 in the test-case sheet).
const { start, stop, expectError, missingId } = require('./helpers/drafts');
const { LegalSourceModel } = require('../dist/models/legalSource.model');
const { LegalKnowledgeChunkModel } = require('../dist/models/legalKnowledgeChunk.model');
const { previewStudioLaw } = require('../dist/services/drafting/studioLegalSources.service');

beforeAll(start);
afterAll(stop);
const NOT_READY = 'Một số văn bản không phù hợp với mẫu hợp đồng, không còn sẵn sàng hoặc đã thay đổi hiệu lực. Hãy chọn lại luật áp dụng.';
let sequence = 0;
async function law(chunks, fields = {}) {
  const source = await LegalSourceModel.create({
    code: `preview_${++sequence}`, title: `Bộ luật xem trước ${sequence}`, documentNumber: `${sequence}/2019/QH14`, sourceType: 'law', citationLabel: `BL ${sequence}`, ...fields,
  });
  for (let i = chunks; i >= 1; i--)
    await LegalKnowledgeChunkModel.create({ legalSourceId: source._id, order: i, articleRef: `Điều ${i}`, articleTitle: `Tiêu đề ${i}`, chunkText: `Nội dung điều ${i}.`, hierarchy: [{ level: 'chapter', number: 'I', title: 'Quy định chung' }] });
  return source;
}

test('UTCID01: the source details and its first 8 articles are shown in order', async () => {
  const source = await law(10);
  const preview = await previewStudioLaw(source.id, 1);
  expect(preview.source).toMatchObject({ id: source.id, code: source.code, title: source.title, documentNumber: source.documentNumber });
  expect(preview.chunks.map((chunk) => chunk.articleRef)).toEqual(['Điều 1', 'Điều 2', 'Điều 3', 'Điều 4', 'Điều 5', 'Điều 6', 'Điều 7', 'Điều 8']);
  expect(preview.chunks[0]).toMatchObject({ articleTitle: 'Tiêu đề 1', text: 'Nội dung điều 1.', hierarchy: [{ level: 'chapter', number: 'I', title: 'Quy định chung' }] });
  expect(preview).toMatchObject({ page: 1, pages: 2, total: 10 });
});

test('UTCID02: the second page shows the remaining articles', async () => {
  const source = await law(10);
  expect((await previewStudioLaw(source.id, 2)).chunks.map((chunk) => chunk.articleRef)).toEqual(['Điều 9', 'Điều 10']);
});

test('UTCID03: exactly 8 articles fit one page', async () => {
  const source = await law(8);
  expect(await previewStudioLaw(source.id, 1)).toMatchObject({ pages: 1, total: 8 });
  expect((await previewStudioLaw(source.id, 2)).chunks).toEqual([]);
});

test('UTCID04: an unknown source or a source without articles cannot be previewed', async () => {
  await expectError(previewStudioLaw(missingId(), 1), NOT_READY, 400);
  await expectError(previewStudioLaw((await law(0)).id, 1), NOT_READY, 400);
});

test('UTCID05: a repealed source cannot be previewed', async () => {
  await expectError(previewStudioLaw((await law(3, { status: 'repealed' })).id, 1), NOT_READY, 400);
});
