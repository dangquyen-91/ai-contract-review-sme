// Unit test cases for LEG-01 previewLegalSource (UTCID01–UTCID09 in the test-case sheet).
const { start, stop, previewLegalSource, lawText, txt, OFFICIAL, ARTICLES, expectError } = require('./helpers/legal');

beforeAll(start);
afterAll(stop);
const preview = (text, input = {}, reference) => previewLegalSource(txt(text), { code: 'preview_law', documentNumber: '99/2026/QH15', origin: OFFICIAL, ...input }, reference);

test('UTCID01: the articles, number and coverage of the file are shown before saving', async () => {
  const result = await preview(lawText());
  expect(result).toMatchObject({ documentNumber: '99/2026/QH15', coverage: { articleCount: 3, firstArticle: 1, lastArticle: 3, complete: true }, extraction: { method: 'txt' } });
  expect(result.chunks.map((chunk) => [chunk.order, chunk.articleRef, chunk.articleTitle])).toEqual([
    [0, 'Điều 1', 'Phạm vi điều chỉnh'], [1, 'Điều 2', 'Đối tượng áp dụng'], [2, 'Điều 3', 'Giao kết hợp đồng'],
  ]);
  expect(result.checks).toMatchObject({ origin: { ok: true }, documentNumber: { result: 'match' }, anchors: { result: 'not_applicable' }, crossCheck: { result: 'not_required' } });
});

test('UTCID02: an article longer than 120 characters is previewed cut to 120', async () => {
  const body = 'Nội dung rất dài '.repeat(20);
  const [chunk] = (await preview(lawText({ articles: [['Điều dài', body]] }))).chunks;
  expect(chunk.preview).toHaveLength(120);
  expect(chunk.characters).toBeGreaterThan(120);
});

test('UTCID03: a different document number and a missing origin are reported without blocking', async () => {
  const result = await preview(lawText(), { documentNumber: '45/2019/QH14', origin: undefined });
  expect(result.checks.documentNumber).toMatchObject({ result: 'mismatch', message: 'The file is numbered 99/2026/QH15, but the legal source is 45/2019/QH14' });
  expect(result.checks.origin).toEqual({ ok: false, message: 'Say where the text was taken from: origin.publisher and origin.url are required' });
});

test('UTCID04: a reference file with the same articles is reported as the same text', async () => {
  const result = await preview(lawText({ title: 'BẢN CHÍNH' }), {}, txt(lawText({ title: 'BẢN THAM CHIẾU' })));
  expect(result.checks.crossCheck).toMatchObject({ result: 'same', compared: 3, differing: 0, sameFile: false });
});

test('UTCID05: a reference file that differs in one article is reported with the difference', async () => {
  const changed = ARTICLES.map(([title, body], i) => (i === 2 ? [title, 'Hợp đồng có thể giao kết bằng lời nói hoặc hành vi cụ thể.'] : [title, body]));
  const result = await preview(lawText(), {}, txt(lawText({ articles: changed })));
  expect(result.checks.crossCheck).toMatchObject({ result: 'different', differing: 1 });
  expect(result.checks.crossCheck.differences[0]).toMatchObject({ article: 'Điều 3' });
});

test('UTCID06: fewer articles than expected are reported as incomplete coverage', async () => {
  const result = await preview(lawText(), { expectedArticleCount: 5 });
  expect(result.coverage).toMatchObject({ articleCount: 3, expectedArticleCount: 5, complete: false });
});

test('UTCID07: an empty file is rejected', async () => {
  await expectError(preview('   '), 'Không đọc được nội dung từ tệp đã tải lên.', 400);
});

test('UTCID08: a file whose content does not match its type is rejected', async () => {
  await expectError(previewLegalSource({ buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]), mimeType: 'image/png', name: 'anh.png' }, {}),
    'Nội dung tệp không khớp định dạng hoặc tệp đã hỏng.', 400);
});

test('UTCID09: a text without article headings is split into plain passages with a warning', async () => {
  const result = await preview('Đây chỉ là một đoạn văn thường, không có điều khoản nào.');
  expect(result.coverage).toMatchObject({ structured: false, articleCount: 0, chunkCount: 1, warnings: ['No "Điều N" headings were found; the text was split into plain passages'] });
  expect(result.chunks[0].articleRef).toBeUndefined();
});
