// Unit test cases for PIPE-02 summarizeContract (UTCID01–UTCID09 in the test-case sheet).
// The AI model and the faithfulness checker are replaced by fakes; quote matching is real.
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'summarize-test-access';
process.env.JWT_REFRESH_SECRET = 'summarize-test-refresh';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
jest.mock('../dist/services/ai/llm.service', () => ({
  ...jest.requireActual('../dist/services/ai/llm.service'),
  generateJson: jest.fn(),
}));
jest.mock('../dist/services/analysis/summaryGrounding.service', () => ({
  ...jest.requireActual('../dist/services/analysis/summaryGrounding.service'),
  checkFaithfulness: jest.fn(async () => new Map()),
}));
const { generateJson } = require('../dist/services/ai/llm.service');
const { checkFaithfulness } = require('../dist/services/analysis/summaryGrounding.service');
const { createRedactor } = require('../dist/services/ai/redaction.service');
const { summarizeContract } = require('../dist/services/analysis/contractSummarization.service');

const CLAUSES = [
  { index: 0, startOffset: 0, text: 'HỢP ĐỒNG LAO ĐỘNG giữa Công ty TNHH Minh Tâm và Ông Nguyễn Văn An, điện thoại 0901234567.' },
  { index: 1, startOffset: 100, text: 'Điều 1. Người lao động làm nhân viên kinh doanh tại TP. Hồ Chí Minh.' },
  { index: 2, startOffset: 200, text: 'Điều 2. Mức lương 15.000.000 đồng mỗi tháng, trả vào ngày 05 hằng tháng.' },
  { index: 3, startOffset: 300, text: 'Điều 3. Thời hạn hợp đồng 12 tháng. Mỗi bên báo trước 30 ngày khi chấm dứt.' },
];
const CONTEXT = {
  profileCode: 'labor_employee',
  contractLabel: 'labor contract',
  governingLaws: ['Bộ luật Lao động 2019'],
  legalSourceCodes: [],
  partyName: 'Người lao động',
  clauseCategories: [],
  redactionPolicy: ['phone'],
};
beforeEach(() => {
  generateJson.mockReset();
  checkFaithfulness.mockReset();
  checkFaithfulness.mockImplementation(async () => new Map());
});
const noRedaction = () => createRedactor('', []);
const point = (text, ...sources) => ({ text, sources: sources.map(([clauseIndex, quote]) => ({ clauseIndex, quote })) });
const answers = (...responses) => responses.forEach((response) => generateJson.mockResolvedValueOnce(response));
/** Makes the faithfulness check reject the points whose text is listed. */
const rejectTexts = (...texts) =>
  checkFaithfulness.mockImplementationOnce(async (items) =>
    new Map(items.map((item) => [item.id, texts.includes(item.text) ? ['thêm điều kiện không có trong hợp đồng'] : []])),
  );

test('UTCID01: grounded points are kept with the exact quote and its offsets in the contract', async () => {
  answers({
    points: [
      point('Bạn làm nhân viên kinh doanh tại TP. Hồ Chí Minh.', [1, 'làm nhân viên kinh doanh tại TP. Hồ Chí Minh']),
      point('Bạn được trả 15.000.000 đồng mỗi tháng.', [2, 'Mức lương 15.000.000 đồng mỗi tháng']),
      point('Hợp đồng kéo dài 12 tháng.', [3, 'Thời hạn hợp đồng 12 tháng']),
    ],
  });
  const summary = await summarizeContract(CONTEXT, CLAUSES, undefined, noRedaction());
  expect(summary.points).toHaveLength(3);
  expect(summary.sources[1]).toEqual({
    pointIndex: 1,
    clauseIndex: 2,
    quote: 'Mức lương 15.000.000 đồng mỗi tháng',
    startOffset: 208,
    endOffset: 243,
  });
  expect(generateJson).toHaveBeenCalledTimes(1);
});

test('UTCID02: a point whose quote is not in the contract is rewritten once and the replacement keeps its place', async () => {
  answers(
    {
      points: [
        point('Bạn được thưởng tháng 13.', [2, 'thưởng tháng 13 bằng một tháng lương']),
        point('Hợp đồng kéo dài 12 tháng.', [3, 'Thời hạn hợp đồng 12 tháng']),
      ],
    },
    { points: [point('Bạn được trả 15.000.000 đồng mỗi tháng.', [2, 'Mức lương 15.000.000 đồng mỗi tháng'])] },
  );
  const summary = await summarizeContract(CONTEXT, CLAUSES, undefined, noRedaction());
  expect(summary.points).toEqual(['Bạn được trả 15.000.000 đồng mỗi tháng.', 'Hợp đồng kéo dài 12 tháng.']);
  expect(generateJson).toHaveBeenCalledTimes(2);
  expect(generateJson.mock.calls[1][0]).toContain('không có câu trích nào khớp nguyên văn hợp đồng');
});

test('UTCID03: a point that fails the faithfulness check and whose replacement also fails is dropped', async () => {
  answers(
    { points: [point('Bạn được thưởng cuối năm.', [2, 'Mức lương 15.000.000 đồng mỗi tháng']), point('Hợp đồng kéo dài 12 tháng.', [3, 'Thời hạn hợp đồng 12 tháng'])] },
    { points: [point('Bạn được thưởng Tết.', [2, 'Mức lương 15.000.000 đồng mỗi tháng'])] },
  );
  rejectTexts('Bạn được thưởng cuối năm.');
  rejectTexts('Bạn được thưởng Tết.');
  const summary = await summarizeContract(CONTEXT, CLAUSES, undefined, noRedaction());
  expect(summary.points).toEqual(['Hợp đồng kéo dài 12 tháng.']);
  expect(summary.sources.every((source) => source.pointIndex === 0)).toBe(true);
});

test('UTCID04: at most five points are kept', async () => {
  const many = Array.from({ length: 7 }, (_, i) => point(`Ý ${i + 1}: thời hạn 12 tháng.`, [3, 'Thời hạn hợp đồng 12 tháng']));
  answers({ points: many });
  const summary = await summarizeContract(CONTEXT, CLAUSES, undefined, noRedaction());
  expect(summary.points).toHaveLength(5);
  expect(summary.points.at(-1)).toBe('Ý 5: thời hạn 12 tháng.');
});

test('UTCID05: a quote that joins two passages with "..." becomes two sources', async () => {
  answers({ points: [point('Hợp đồng 12 tháng, báo trước 30 ngày.', [3, 'Thời hạn hợp đồng 12 tháng ... báo trước 30 ngày'])] });
  const summary = await summarizeContract(CONTEXT, CLAUSES, undefined, noRedaction());
  expect(summary.sources.map((source) => source.quote)).toEqual(['Thời hạn hợp đồng 12 tháng', 'báo trước 30 ngày']);
});

test('UTCID06: a quote cited with the wrong clause number is found in the clause that contains it', async () => {
  answers({ points: [point('Lương trả vào ngày 05.', [1, 'trả vào ngày 05 hằng tháng'])] });
  const summary = await summarizeContract(CONTEXT, CLAUSES, undefined, noRedaction());
  expect(summary.sources).toEqual([expect.objectContaining({ clauseIndex: 2, quote: 'trả vào ngày 05 hằng tháng' })]);
});

test('UTCID07: personal data and the analysis focus are masked for the AI and restored in the result', async () => {
  const redactor = createRedactor(CLAUSES.map((clause) => clause.text).join('\n'), ['phone']);
  generateJson.mockImplementationOnce(async (prompt) => {
    const token = prompt.match(/\[[A-Z_]+_1\]/)[0];
    return { points: [point(`Liên hệ người lao động qua số ${token}.`, [0, `điện thoại ${token}`])] };
  });
  const summary = await summarizeContract(CONTEXT, CLAUSES, 'Kiểm tra số 0901234567', redactor);
  const prompt = generateJson.mock.calls[0][0];
  expect(prompt).not.toContain('0901234567');
  expect(prompt).toContain('The user asked for this analysis direction');
  expect(summary.points).toEqual(['Liên hệ người lao động qua số 0901234567.']);
  expect(summary.sources[0].quote).toBe('điện thoại 0901234567');
});

test('UTCID08: an answer that is not valid twice in a row fails the summary', async () => {
  answers({ items: [] }, { points: 'không hợp lệ' });
  await expect(summarizeContract(CONTEXT, CLAUSES, undefined, noRedaction())).rejects.toMatchObject({
    message: 'AI trả về kết quả kiểm tra không hợp lệ. Vui lòng thử lại.',
    statusCode: 500,
  });
});

test('UTCID09: a cancelled review stops before asking the AI for replacements', async () => {
  const controller = new AbortController();
  generateJson.mockImplementationOnce(async () => {
    controller.abort(new Error('Yêu cầu rà soát đã được hủy.'));
    return { points: [point('Bạn được thưởng tháng 13.', [2, 'thưởng tháng 13 bằng một tháng lương'])] };
  });
  await expect(summarizeContract(CONTEXT, CLAUSES, undefined, noRedaction(), controller.signal)).rejects.toThrow(
    'Yêu cầu rà soát đã được hủy.',
  );
  expect(generateJson).toHaveBeenCalledTimes(1);
});

test('UTCID10: the prompt asks for the business activity from the contract and keeps the chosen industry as background', async () => {
  answers({ points: [point('Hợp đồng kéo dài 12 tháng.', [3, 'Thời hạn hợp đồng 12 tháng'])] });
  await summarizeContract({ ...CONTEXT, industryName: 'Bán lẻ' }, CLAUSES, undefined, noRedaction());
  const prompt = generateJson.mock.calls[0][0];
  expect(prompt).toContain('The user\'s business is in the "Bán lẻ" industry.');
  expect(prompt).toContain('the business activity, goods or services it concerns');
  expect(prompt).toContain('do not state it in a point unless the contract text itself names that field');
});
