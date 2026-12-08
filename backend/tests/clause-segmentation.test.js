// Unit test cases for PROC-02 segmentContractClauses (UTCID01–UTCID09 in the test-case sheet).
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'segmentation-test';
process.env.JWT_REFRESH_SECRET = 'segmentation-test-refresh';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');

jest.mock('../dist/services/ai/llm.service', () => ({ generateJson: jest.fn() }));
const { generateJson } = require('../dist/services/ai/llm.service');
const { segmentContractClauses } = require('../dist/services/analysis/clauseSegmentation.service');
const { createRedactor } = require('../dist/services/ai/redaction.service');

const CATEGORIES = [
  { code: 'scope_of_work', name: 'Phạm vi công việc', description: 'Công việc phải làm' },
  { code: 'payment', name: 'Thanh toán', description: 'Giá và cách trả tiền' },
  { code: 'other', name: 'Khác', description: 'Nội dung khác' },
];
const ARTICLES = [
  'HỢP ĐỒNG DỊCH VỤ',
  'Bên B: Ông Nguyễn Văn An, CCCD 012345678901.',
  'Điều 1. Phạm vi công việc',
  'Bên B thiết kế website cho Bên A.',
  'Điều 2. Giá dịch vụ',
  'Giá dịch vụ là 50.000.000 đồng.',
  'Điều 3. Thanh toán',
  'Bên A thanh toán trong 10 ngày.',
].join('\n');
const PLAIN = 'Bên A thuê Bên B dọn dẹp văn phòng mỗi tuần. Phí dọn dẹp là 2.000.000 đồng mỗi tháng và được trả vào ngày 05.';

const options = (text, categories = CATEGORIES) => ({
  contractLabel: 'service contract', categories, redactor: createRedactor(text, ['person_name', 'national_id']),
});
const sectionsOf = (prompt) => [...prompt.matchAll(/\[section (\d+)\]/g)].map((m) => Number(m[1]));
const answer = (ids, category = 'payment') => ({ sections: ids.map((sectionId) => ({ sectionId, category, summary: `Tóm tắt phần ${sectionId}.` })) });

beforeEach(() => generateJson.mockReset());

test('UTCID01: a contract with numbered articles is split at each article', async () => {
  generateJson.mockImplementation(async (prompt) => answer(sectionsOf(prompt)));
  const clauses = await segmentContractClauses(ARTICLES, options(ARTICLES));
  expect(clauses.map((c) => c.title)).toEqual([undefined, 'Điều 1. Phạm vi công việc', 'Điều 2. Giá dịch vụ', 'Điều 3. Thanh toán']);
  expect(clauses.every((c) => ARTICLES.slice(c.startOffset, c.endOffset) === c.text)).toBe(true);
  expect(clauses[1]).toMatchObject({ index: 1, category: 'payment', summary: 'Tóm tắt phần 1.' });
  expect(generateJson).toHaveBeenCalledTimes(1);
});

test('UTCID02: a contract without articles is split where the AI says each clause starts', async () => {
  generateJson.mockResolvedValueOnce({ clauses: [
    { startMarker: 'Bên A thuê Bên B dọn dẹp', category: 'scope_of_work', summary: 'Dọn dẹp mỗi tuần.' },
    { title: 'Phí', startMarker: 'Phí dọn dẹp là 2.000.000 đồng', category: 'payment', summary: 'Phí hằng tháng.' },
  ] });
  const clauses = await segmentContractClauses(PLAIN, options(PLAIN));
  expect(clauses.map((c) => [c.text, c.category, c.title])).toEqual([
    ['Bên A thuê Bên B dọn dẹp văn phòng mỗi tuần.', 'scope_of_work', undefined],
    ['Phí dọn dẹp là 2.000.000 đồng mỗi tháng và được trả vào ngày 05.', 'payment', 'Phí'],
  ]);
});

test('UTCID03: personal data is masked for the AI and restored in the summaries', async () => {
  generateJson.mockImplementation(async (prompt) => ({ sections: sectionsOf(prompt).map((sectionId) => ({
    sectionId, category: 'other', summary: 'Bên B là [PERSON_1].' })) }));
  const clauses = await segmentContractClauses(ARTICLES, options(ARTICLES));
  const prompt = generateJson.mock.calls[0][0];
  expect(prompt).not.toMatch(/Nguyễn Văn An|012345678901/);
  expect(prompt).toContain('[PERSON_1]');
  expect(clauses[0].summary).toBe('Bên B là Nguyễn Văn An.');
  expect(clauses[0].text).toContain('012345678901');
});

test('UTCID04: sections the AI skips are asked once more, then fall back to "other"', async () => {
  generateJson.mockResolvedValueOnce(answer([0, 1])).mockResolvedValueOnce(answer([2]));
  const clauses = await segmentContractClauses(ARTICLES, options(ARTICLES));
  expect(generateJson).toHaveBeenCalledTimes(2);
  expect(sectionsOf(generateJson.mock.calls[1][0])).toEqual([2, 3]);
  expect(clauses[2]).toMatchObject({ category: 'payment', summary: 'Tóm tắt phần 2.' });
  expect(clauses[3]).toMatchObject({ category: 'other', summary: 'Chưa thể tóm tắt tự động phần này của hợp đồng.' });
});

test('UTCID05: more than 20 articles are sent to the AI in batches of 20', async () => {
  const long = Array.from({ length: 25 }, (_, i) => `Điều ${i + 1}. Nội dung điều ${i + 1}`).join('\n');
  generateJson.mockImplementation(async (prompt) => answer(sectionsOf(prompt)));
  const clauses = await segmentContractClauses(long, options(long));
  expect(clauses).toHaveLength(25);
  expect(generateJson.mock.calls.map(([prompt]) => sectionsOf(prompt).length)).toEqual([20, 5]);
});

test('UTCID06: the clause categories must include "other"', async () => {
  await expect(segmentContractClauses(ARTICLES, options(ARTICLES, CATEGORIES.slice(0, 2))))
    .rejects.toMatchObject({ message: 'Danh mục điều khoản phải có mục “Khác”.', statusCode: 500 });
  expect(generateJson).not.toHaveBeenCalled();
});

test('UTCID07: an invalid AI answer for the articles fails', async () => {
  generateJson.mockResolvedValue({ sections: [{ sectionId: 0, category: 'unknown', summary: 'x' }] });
  await expect(segmentContractClauses(ARTICLES, options(ARTICLES)))
    .rejects.toMatchObject({ message: 'AI trả về kết quả phân loại điều khoản không hợp lệ. Vui lòng thử lại.', statusCode: 500 });
});

test('UTCID08: an invalid AI answer for the clause markers fails', async () => {
  generateJson.mockResolvedValueOnce({ clauses: [{ startMarker: '', category: 'payment', summary: 'x' }] });
  await expect(segmentContractClauses(PLAIN, options(PLAIN)))
    .rejects.toMatchObject({ message: 'AI trả về kết quả tách điều khoản không hợp lệ. Vui lòng thử lại.', statusCode: 500 });
});

test('UTCID09: clause markers that are not in the text fail', async () => {
  generateJson.mockResolvedValueOnce({ clauses: [{ startMarker: 'Điều khoản không có trong hợp đồng', category: 'payment', summary: 'x' }] });
  await expect(segmentContractClauses(PLAIN, options(PLAIN)))
    .rejects.toMatchObject({ message: 'Không xác định được các điều khoản trong nội dung hợp đồng.', statusCode: 500 });
});
