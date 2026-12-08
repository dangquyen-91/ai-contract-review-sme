// Unit test cases for DRF-18 readStudioReference (UTCID01–UTCID07 in the test-case sheet).
const { start, stop, upload, expectError } = require('./helpers/drafts');
const { createDraftDocx } = require('../dist/services/drafting/docx.service');
const { readStudioReference } = require('../dist/services/drafting/studioReference.service');

beforeAll(start);
afterAll(stop);
const CHOOSE = 'Vui lòng chọn tệp tham khảo tối đa 2 MB.';
const TOO_LONG = 'Tài liệu tham khảo tối đa 12.000 ký tự. Vui lòng tách phần cần dùng.';

test('UTCID01: the text of a TXT reference is read with its name', async () => {
  await expect(readStudioReference(upload('mau-dieu-khoan.txt', 'Điều khoản bảo mật mẫu của công ty.'))).resolves.toEqual({
    name: 'mau-dieu-khoan.txt', text: 'Điều khoản bảo mật mẫu của công ty.',
  });
});

test('UTCID02: the text of a Word reference is read', async () => {
  const { text } = await readStudioReference(upload('mau.docx', await createDraftDocx('Điều khoản thanh toán mẫu trong 30 ngày.')));
  expect(text).toContain('Điều khoản thanh toán mẫu trong 30 ngày.');
});

test('UTCID03: control characters and slashes are removed from the file name', async () => {
  const { name } = await readStudioReference(upload('thu\u0001muc/mau\\a.txt', 'Nội dung tham khảo'));
  expect(name).toBe('thumucmaua.txt');
});

test('UTCID04: a missing file or a file over 2 MB is rejected', async () => {
  await expectError(readStudioReference(), CHOOSE, 400);
  await expectError(readStudioReference(upload('lon.txt', Buffer.alloc(2 * 1024 * 1024 + 1, 'a'))), CHOOSE, 400);
});

test('UTCID05: a text of 12,000 characters is accepted, 12,001 characters are rejected', async () => {
  expect((await readStudioReference(upload('vua.txt', 'a'.repeat(12000)))).text).toHaveLength(12000);
  await expectError(readStudioReference(upload('dai.txt', 'a'.repeat(12001))), TOO_LONG, 400);
});

test('UTCID06: unsupported files are rejected', async () => {
  await expectError(readStudioReference(upload('bang.xlsx', 'PK')), 'Chỉ hỗ trợ tệp PDF có chữ, Word .docx hoặc TXT UTF-8.', 400);
});

test('UTCID07: an empty reference is rejected', async () => {
  await expectError(readStudioReference(upload('rong.txt', '')), 'Tệp chưa có nội dung chữ đọc được. PDF dạng ảnh cần chuyển thành văn bản trước.', 400);
});
