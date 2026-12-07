// Unit test cases for DRF-14 importDraft (UTCID01–UTCID08 in the test-case sheet).
const {
  start, stop, business, personal, importDraft, expectError, upload, blocksOf,
} = require('./helpers/drafts');
const { createDraftDocx } = require('../dist/services/drafting/docx.service');

beforeAll(start);
afterAll(stop);
const TEXT = 'HỢP ĐỒNG DỊCH VỤ BẢO TRÌ\nĐiều 1. Bên A bảo trì hệ thống máy chủ cho Bên B mỗi tháng.\nĐiều 2. Phí bảo trì 5.000.000 đồng mỗi tháng.';
const input = (fields = {}) => ({ templateCode: 'service', ourParty: 'provider', ...fields });
const CHOOSE = 'Vui lòng chọn tệp hợp đồng tối đa 10 MB.';

test('UTCID01: a TXT contract becomes a studio draft titled after the file', async () => {
  const { ownerActor } = await business();
  const draft = await importDraft(ownerActor, input(), upload('hop-dong-bao-tri.txt', TEXT));
  expect(draft).toMatchObject({ title: 'hop-dong-bao-tri', templateCode: 'service', ourParty: 'provider', status: 'draft' });
  expect(draft.content).toContain('Điều 2. Phí bảo trì 5.000.000 đồng mỗi tháng.');
  expect(blocksOf(draft).some((block) => block.text === 'Điều 1. Bên A bảo trì hệ thống máy chủ cho Bên B mỗi tháng.')).toBe(true);
});

test('UTCID02: a Word contract is imported and the given title is used', async () => {
  const { actor } = await personal();
  const docx = await createDraftDocx(TEXT);
  const draft = await importDraft(actor, { templateCode: 'labor', ourParty: 'employee', title: 'Hợp đồng lao động tải lên' }, upload('hop-dong.docx', docx));
  expect(draft.title).toBe('Hợp đồng lao động tải lên');
  expect(draft.content).toContain('Phí bảo trì 5.000.000 đồng');
});

test('UTCID03: a file name shorter than 2 characters gives a default title', async () => {
  const { ownerActor } = await business();
  expect((await importDraft(ownerActor, input(), upload('a.txt', TEXT))).title).toBe('Hợp đồng tải lên');
});

test('UTCID04: a missing file is rejected', async () => {
  const { ownerActor } = await business();
  await expectError(importDraft(ownerActor, input()), CHOOSE, 400);
});

test('UTCID05: a file of 10 MB is accepted, one byte more is rejected', async () => {
  const { ownerActor } = await business();
  const limit = 10 * 1024 * 1024;
  const fit = Buffer.alloc(limit, ' ');
  Buffer.from(TEXT).copy(fit);
  await expect(importDraft(ownerActor, input(), upload('lon.txt', fit))).resolves.toMatchObject({ status: 'draft' });
  await expectError(importDraft(ownerActor, input(), upload('qua-lon.txt', Buffer.alloc(limit + 1, ' '))), CHOOSE, 400);
});

test('UTCID06: file types other than PDF, DOCX and TXT are rejected', async () => {
  const { ownerActor } = await business();
  await expectError(importDraft(ownerActor, input(), upload('anh.png', Buffer.from([0x89, 0x50, 0x4e, 0x47]))), 'Chỉ hỗ trợ tệp PDF có chữ, Word .docx hoặc TXT UTF-8.', 400);
});

test('UTCID07: a file without readable text is rejected', async () => {
  const { ownerActor } = await business();
  await expectError(importDraft(ownerActor, input(), upload('trong.txt', '   \n  ')), 'Tệp chưa có nội dung chữ đọc được. PDF dạng ảnh cần chuyển thành văn bản trước.', 400);
});

test('UTCID08: a TXT file that is not UTF-8 or a broken Word file cannot be read', async () => {
  const { ownerActor } = await business();
  await expectError(importDraft(ownerActor, input(), upload('latin.txt', Buffer.from([0x48, 0xff, 0xfe, 0x41]))), 'Không đọc được tài liệu. Hãy thử PDF có chữ, Word .docx hoặc TXT UTF-8.', 400);
  await expectError(importDraft(ownerActor, input(), upload('hong.docx', Buffer.from('PKnot a zip'))), 'Nội dung tệp không khớp định dạng hoặc tệp đã hỏng.', 400);
});
