// Unit test cases for PROC-01 extractContractText (UTCID01–UTCID09 in the test-case sheet).
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'extraction-test';
process.env.JWT_REFRESH_SECRET = 'extraction-test-refresh';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');

jest.mock('tesseract.js', () => {
  const recognize = jest.fn();
  return {
    recognize,
    createWorker: jest.fn(async () => ({ terminate: jest.fn() })),
    createScheduler: jest.fn(() => ({ addWorker: jest.fn(), addJob: (_name, image) => recognize(image), terminate: jest.fn() })),
  };
});
jest.mock('../dist/services/contract/documentPageCount.service', () => ({ countDocxPages: jest.fn() }));

const { execFileSync } = require('child_process');
const path = require('path');
const JSZip = require('jszip');
const tesseract = require('tesseract.js');
const { AppError } = require('../dist/errors/AppError');
const { extractContractText } = require('../dist/services/contract/textExtraction.service');
const { countDocxPages } = require('../dist/services/contract/documentPageCount.service');

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

beforeEach(() => jest.clearAllMocks());

async function docx(paragraphs) {
  const ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml', `<w:document xmlns:w="${ns}"><w:body>${paragraphs.map((t) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`);
  return zip.generateAsync({ type: 'nodebuffer' });
}

/** Extracts a generated PDF outside Jest's VM, where the MuPDF ES module can be loaded. */
function extractPdf(pages) {
  const script = `
    const line = 'HOP DONG DICH VU giua Cong ty Minh Tam va Cong ty Binh An';
    const content = 'BT /F1 12 Tf 72 720 Td (' + line + ') Tj ET';
    const kids = Array.from({ length: ${pages} }, (_, i) => (i + 5) + ' 0 R').join(' ');
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Count ${pages} /Kids [' + kids + '] >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      '<< /Length ' + content.length + ' >>\\nstream\\n' + content + '\\nendstream',
      ...Array.from({ length: ${pages} }, () => '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 3 0 R >> >> >>'),
    ];
    let pdf = '%PDF-1.4\\n'; const offsets = [];
    objects.forEach((body, i) => { offsets.push(pdf.length); pdf += (i + 1) + ' 0 obj\\n' + body + '\\nendobj\\n'; });
    const xref = pdf.length;
    pdf += 'xref\\n0 ' + (objects.length + 1) + '\\n0000000000 65535 f \\n' + offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \\n').join('');
    pdf += 'trailer\\n<< /Size ' + (objects.length + 1) + ' /Root 1 0 R >>\\nstartxref\\n' + xref + '\\n%%EOF';
    const { extractContractText } = require('./dist/services/contract/textExtraction.service');
    const progress = [];
    extractContractText(Buffer.from(pdf, 'latin1'), 'application/pdf', (p) => progress.push(p))
      .then((result) => { console.log(JSON.stringify({ ...result, text: result.text?.split('\\n\\n')[0], pages: result.text?.split('\\n\\n').length, progress: progress.at(-1) })); process.exit(0); });
  `;
  const output = execFileSync(process.execPath, ['-e', script], {
    cwd: path.resolve(__dirname, '..'), timeout: 60000, windowsHide: true, env: { ...process.env },
  }).toString();
  return JSON.parse(output.trim().split('\n').at(-1));
}

test('UTCID01: the text layer of a PDF is read page by page', () => {
  const result = extractPdf(2);
  expect(result).toMatchObject({
    status: 'completed',
    text: 'HOP DONG DICH VU giua Cong ty Minh Tam va Cong ty Binh An',
    pages: 2,
    quality: { method: 'text_layer', pageCount: 2, ocrPageCount: 0, lowConfidence: false },
    progress: { processedPages: 2, totalPages: 2 },
  });
});

test('UTCID02: a Word file is read and its pages are counted', async () => {
  countDocxPages.mockResolvedValueOnce(3);
  const result = await extractContractText(await docx(['HỢP ĐỒNG DỊCH VỤ', 'Điều 1. Phạm vi công việc']), DOCX);
  expect(result).toEqual({
    status: 'completed',
    text: 'HỢP ĐỒNG DỊCH VỤ\n\nĐiều 1. Phạm vi công việc',
    quality: { method: 'docx', pageCount: 3, ocrPageCount: 0, lowConfidence: false },
  });
});

test('UTCID03: a photo of a contract is read with OCR', async () => {
  tesseract.recognize.mockResolvedValueOnce({ data: { text: 'HỢP ĐỒNG THUÊ NHÀ\r\nĐiều 1. Tiền thuê  ', confidence: 91 } });
  const progress = jest.fn();
  const result = await extractContractText(PNG, 'image/png', progress);
  expect(result).toEqual({
    status: 'completed',
    text: 'HỢP ĐỒNG THUÊ NHÀ\nĐiều 1. Tiền thuê',
    quality: { method: 'ocr', pageCount: 1, ocrPageCount: 1, ocrConfidence: 91, lowConfidence: false },
  });
  expect(progress).toHaveBeenCalledWith({ processedPages: 1, totalPages: 1 });
});

test('UTCID04: an OCR confidence below 70 is flagged as low quality', async () => {
  tesseract.recognize.mockResolvedValueOnce({ data: { text: 'Hop dong mo nhoe', confidence: 69 } });
  const result = await extractContractText(PNG, 'image/jpeg');
  expect(result.quality).toMatchObject({ ocrConfidence: 69, lowConfidence: true });
});

test('UTCID05: only the first 100 pages of a longer PDF are read', () => {
  const result = extractPdf(101);
  expect(result).toMatchObject({ status: 'completed', pages: 100, quality: { pageCount: 101, truncatedAtPage: 100 } });
}, 60000);

test('UTCID06: a file type without text extraction is unsupported', async () => {
  expect(await extractContractText(Buffer.from('plain text'), 'text/plain'))
    .toEqual({ status: 'unsupported', error: 'Chưa hỗ trợ đọc nội dung tệp text/plain.' });
});

test('UTCID07: a file without readable text fails', async () => {
  tesseract.recognize.mockResolvedValueOnce({ data: { text: '   ', confidence: 0 } });
  const result = await extractContractText(PNG, 'image/png');
  expect(result).toMatchObject({ status: 'failed', error: 'Không tìm thấy nội dung đọc được trong tệp.', quality: { method: 'ocr' } });
});

test('UTCID08: a damaged Word file fails', async () => {
  const result = await extractContractText(Buffer.from('not a zip archive'), DOCX);
  expect(result).toMatchObject({ status: 'failed', error: 'Nội dung tệp không khớp định dạng hoặc tệp đã hỏng.', errorCode: undefined });
  expect(countDocxPages).not.toHaveBeenCalled();
});

test('UTCID09: a Word file whose pages cannot be counted keeps the error code', async () => {
  countDocxPages.mockRejectedValueOnce(new AppError('Chưa đếm được số trang Word.', 503, true, 'REVIEW_PAGE_COUNT_UNAVAILABLE'));
  const result = await extractContractText(await docx(['HỢP ĐỒNG']), DOCX);
  expect(result).toEqual({ status: 'failed', error: 'Chưa đếm được số trang Word.', errorCode: 'REVIEW_PAGE_COUNT_UNAVAILABLE' });
});
