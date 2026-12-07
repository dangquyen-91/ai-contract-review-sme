// Unit test cases for DOC-01 getRedactedContractDocx (UTCID01–UTCID07 in the test-case sheet).
const h = require('./helpers/contracts');
const JSZip = require('jszip');

beforeAll(h.start);
afterAll(h.stop);
beforeEach(() => jest.clearAllMocks());

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const TEXT = 'Bên B: Ông Nguyễn Văn An\nCCCD: 079203001234\nĐiện thoại: 0903123456';

async function wordFile(lines) {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml', `<w:document xmlns:w="${W}"><w:body>${lines.map((t) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`).join('')}<w:sectPr/></w:body></w:document>`);
  return zip.generateAsync({ type: 'nodebuffer' });
}
const binary = (request) => request.buffer(true).parse((res, done) => {
  const chunks = [];
  res.on('data', (chunk) => chunks.push(chunk));
  res.on('end', () => done(null, Buffer.concat(chunks)));
});
const documentXml = async (buffer) => (await JSZip.loadAsync(buffer)).file('word/document.xml').async('string');
const redacted = (w, contract, query = '') => h.call('get', `/contracts/${contract.id}/file?redacted=true${query}`, w.owner);
const wordContract = (space, fields = {}) => h.addContract(space, { text: TEXT, fileName: 'hop-dong-lao-dong.docx', mimeType: DOCX, ...fields });

test('UTCID01: the Word file is returned with personal data masked', async () => {
  const w = await h.business();
  const { contract } = await wordContract(w);
  h.storage.downloadContractFile.mockResolvedValueOnce(await wordFile(TEXT.split('\n')));
  const response = await binary(redacted(w, contract));
  expect(response.status).toBe(200);
  const xml = await documentXml(response.body);
  expect(xml).not.toMatch(/Nguyễn Văn An|079203001234|0903123456/);
  expect(xml).toContain('Cá nhân 1');
  expect(xml).toContain('456');
});

test('UTCID02: the masked copy is never cached and keeps the original file name', async () => {
  const w = await h.business();
  const { contract } = await wordContract(w);
  h.storage.downloadContractFile.mockResolvedValueOnce(await wordFile(['Bên B: Ông Nguyễn Văn An']));
  const response = await binary(redacted(w, contract));
  expect(response.headers).toMatchObject({
    'content-type': DOCX, 'cache-control': 'private, no-store', 'x-lawscan-redacted': 'partial',
  });
  expect(response.headers['content-disposition']).toContain("filename*=UTF-8''hop-dong-lao-dong-redacted.docx");
});

test('UTCID03: an older version can be opened by its id', async () => {
  const w = await h.business();
  const { contract, version } = await wordContract(w, { fileName: 'ban-dau.docx' });
  await h.addVersion(contract, { text: TEXT, fileName: 'ban-sua.docx', mimeType: DOCX });
  h.storage.downloadContractFile.mockResolvedValueOnce(await wordFile(['Bên B: Ông Nguyễn Văn An']));
  const response = await binary(redacted(w, contract, `&versionId=${version.id}`));
  expect(response.headers['content-disposition']).toContain('ban-dau-redacted.docx');
  expect(h.storage.downloadContractFile).toHaveBeenCalledWith(expect.objectContaining({ key: expect.stringContaining('ban-dau.docx') }));
});

test('UTCID04: only a Word file has a masked copy', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(w);
  await h.expectError(redacted(w, contract), 'Chỉ tệp DOCX mới xem trước được bản đã che thông tin.', 400);
  expect(h.storage.downloadContractFile).not.toHaveBeenCalled();
});

test('UTCID05: a version without a stored file is not found', async () => {
  const w = await h.business();
  const { contract } = await wordContract(w, { version: { fileKey: undefined } });
  await h.expectError(redacted(w, contract), 'Hợp đồng này không có tệp gốc.', 404);
});

test('UTCID06: a version id that does not belong to the contract is not found', async () => {
  const w = await h.business();
  const { contract } = await wordContract(w);
  await h.expectError(redacted(w, contract, `&versionId=${h.missingId()}`), 'Không tìm thấy phiên bản hợp đồng.', 404);
});

test('UTCID07: a contract of another organization is not found and its file is never read', async () => {
  const w = await h.business();
  const { contract } = await wordContract(await h.business('Công ty Khác'));
  await h.expectError(redacted(w, contract), 'Không tìm thấy hợp đồng.', 404);
  expect(h.storage.downloadContractFile).not.toHaveBeenCalled();
});
