// Unit test cases for LEG-14 getLegalSourcePartFile (UTCID01–UTCID06 in the test-case sheet).
const {
  start, stop, manager, created, createLegalSource, applyContentReplacement, getLegalSourcePartFile, sourceInput, lawText, txt, ARTICLES,
  OFFICIAL, expectError, missingId, LegalSourceModel,
} = require('./helpers/legal');

beforeAll(start);
afterAll(stop);
const fileOf = (source, ...args) => getLegalSourcePartFile(String(source._id), ...args);

test('UTCID01: the stored file of a part is given as a short-lived link with its name, type and hash', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  const link = await fileOf(source, 0);
  expect(link).toMatchObject({ fileName: source.parts[0].fileName, mimeType: 'text/plain', fileHash: source.parts[0].fileHash });
  expect(link.url).toMatch(/^https:\/\/files\.test\/legal-sources\//);
  expect(link.expiresAt).toBeInstanceOf(Date);
});

test('UTCID02: a replaced part is still available among the previous parts', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  await applyContentReplacement(String(source._id), actor, txt(lawText({ title: 'BẢN THAY CHO TỆP CŨ' })));
  expect(await fileOf(source, 0, true)).toMatchObject({ fileName: source.parts[0].fileName });
});

test('UTCID03: the reference file a part was compared with can be downloaded', async () => {
  const { actor } = await manager();
  const changed = ARTICLES.map(([title, body], i) => (i === 2 ? [title, 'Nội dung tham chiếu khác.'] : [title, body]));
  const source = await createLegalSource({
    input: sourceInput({ origin: { publisher: 'other', url: 'https://example.vn/luat' }, referenceOrigin: OFFICIAL, acknowledgeDifferences: true }),
    file: txt(lawText({ title: 'LUẬT CÓ TỆP THAM CHIẾU' })), referenceFile: txt(lawText({ title: 'TỆP THAM CHIẾU', articles: changed }), 'tham-chieu.txt'), actor,
  });
  expect(await fileOf(source, 0, false, true)).toMatchObject({ fileName: 'tham-chieu.txt', mimeType: 'text/plain' });
});

test('UTCID04: a part that was never compared has no reference file', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  await expectError(fileOf(source, 0, false, true), 'Phần này chưa được so sánh với tệp tham chiếu.', 404);
});

test('UTCID05: a part index that does not exist is not found', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  await expectError(fileOf(source, 1), 'Không tìm thấy phần văn bản pháp luật.', 404);
  await expectError(getLegalSourcePartFile(missingId(), 0), 'Không tìm thấy văn bản pháp luật.', 404);
});

test('UTCID06: a part uploaded before files were stored has no file to give', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  await LegalSourceModel.updateOne({ _id: source._id }, { $unset: { 'parts.0.fileKey': '' } });
  await expectError(fileOf(source, 0), 'Phần này được tải lên trước khi hệ thống lưu tệp gốc. Vui lòng tải lại để lưu tệp.', 404);
});
