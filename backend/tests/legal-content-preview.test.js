// Unit test cases for LEG-15 previewContentReplacement (UTCID01–UTCID05 in the test-case sheet).
const {
  start, stop, manager, created, previewContentReplacement, lawText, txt, ARTICLES, expectError, missingId, chunksOf,
} = require('./helpers/legal');

beforeAll(start);
afterAll(stop);
const NEW_TEXT = [ARTICLES[0], ['Đối tượng áp dụng', 'Luật này áp dụng đối với mọi tổ chức.'], ARTICLES[2], ['Hiệu lực', 'Luật có hiệu lực từ năm 2027.']];
const preview = (source, text, input) => previewContentReplacement(String(source._id), txt(text), input);

test('UTCID01: the changes a replacement would make are shown without saving anything', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  const result = await preview(source, lawText({ title: 'BẢN XEM TRƯỚC', articles: NEW_TEXT }));
  expect(result).toMatchObject({ documentNumber: '99/2026/QH15', changes: { unchanged: 2, changed: 1, added: 1, removed: 0, changedRefs: ['Điều 2'], addedRefs: ['Điều 4'] } });
  expect(result.checks).toMatchObject({ origin: { ok: true }, documentNumber: { result: 'match' }, crossCheck: { result: 'not_required' } });
  expect(await chunksOf(source._id)).toHaveLength(3);
});

test('UTCID02: a different document number is shown as a warning instead of an error', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  const result = await preview(source, lawText({ number: '7/2021/QH15', title: 'BẢN SỐ KHÁC XEM TRƯỚC' }));
  expect(result.checks.documentNumber.result).toBe('mismatch');
  expect(result.coverage.warnings).toContain('The file is numbered 7/2021/QH15, but the legal source is 99/2026/QH15');
});

test('UTCID03: the stored file itself cannot be previewed as a replacement', async () => {
  const { actor } = await manager();
  const text = lawText({ title: 'TỆP ĐANG DÙNG' });
  const source = await created(actor, { text });
  await expectError(preview(source, text), 'Tệp này giống hệt tệp đã lưu. Vui lòng dùng chức năng Phân tích lại.', 409);
});

test('UTCID04: a file of another source is rejected', async () => {
  const { actor } = await manager();
  const other = await created(actor, { text: lawText({ title: 'TỆP NGUỒN KHÁC XEM TRƯỚC' }) });
  const source = await created(actor);
  await expectError(preview(source, lawText({ title: 'TỆP NGUỒN KHÁC XEM TRƯỚC' })), `Tệp này đã được tải lên cho văn bản "${other.title}".`, 409);
});

test('UTCID05: an unknown source is not found', async () => {
  await expectError(previewContentReplacement(missingId(), txt(lawText({ title: 'XEM TRƯỚC KHÔNG NGUỒN' }))), 'Không tìm thấy văn bản pháp luật.', 404);
});
