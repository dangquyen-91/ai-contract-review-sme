// Unit test cases for PIPE-07 writeAssessment (UTCID01–UTCID09 in the test-case sheet).
// The AI model is a fake; the prompt building and the filtering of points are real.
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'assessment-test-access';
process.env.JWT_REFRESH_SECRET = 'assessment-test-refresh';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
jest.mock('../dist/services/ai/llm.service', () => ({
  ...jest.requireActual('../dist/services/ai/llm.service'),
  generateJson: jest.fn(),
}));
const { generateJson } = require('../dist/services/ai/llm.service');
const { createRedactor } = require('../dist/services/ai/redaction.service');
const { writeAssessment } = require('../dist/services/playbook/reviewAssessment.service');
const { playbook } = require('./helpers/playbook');

const CONTEXT = {
  profileCode: 'labor', contractLabel: 'labor contract', governingLaws: [], legalSourceCodes: [],
  partyName: 'Người lao động', clauseCategories: [], redactionPolicy: ['phone'],
};
const result = (fields) => ({
  group: 'clarity', outcome: 'failed', title: 'Thời điểm trả lương chưa rõ', evidence: [], fields: {}, facts: [],
  basis: { kind: 'criterion', statement: '' }, legalArticles: [], whyItMatters: 'Khó đòi lương khi trả chậm.', ...fields,
});
const RESULTS = [
  result({ code: 'TL-02', clauseIndex: 2 }),
  result({ code: 'TL-04', group: 'compliance', title: 'Mức khấu trừ lương vượt 30%', clauseIndex: 2 }),
  result({ code: 'TL-01', outcome: 'passed', title: 'Có mức lương' }),
  result({ code: 'LD-01', outcome: 'passed', title: 'Có công việc và địa điểm làm việc' }),
];
const input = (fields = {}) => ({
  context: CONTEXT,
  results: RESULTS,
  documentFindings: [],
  referrals: [],
  problemOf: (item) => [`Vấn đề của ${item.code}.`],
  redactor: createRedactor('', []),
  playbook,
  ...fields,
});
const aiSays = (...points) => generateJson.mockResolvedValueOnce({ points: points.map(([text, codes]) => ({ text, codes })) });

beforeEach(() => generateJson.mockReset());

test('UTCID01: points that cite listed results are kept with their codes', async () => {
  aiSays(['Hợp đồng chưa nêu rõ ngày trả lương.', ['[TL-02]']], ['Hợp đồng đã có công việc và địa điểm làm việc.', ['LD-01']]);
  expect(await writeAssessment(input())).toEqual([
    { text: 'Hợp đồng chưa nêu rõ ngày trả lương.', checkCodes: ['TL-02'] },
    { text: 'Hợp đồng đã có công việc và địa điểm làm việc.', checkCodes: ['LD-01'] },
  ]);
});

test('UTCID02: a point that cites no listed result is dropped', async () => {
  aiSays(['Hợp đồng thiếu điều khoản bảo mật.', ['BM-01']], ['Ngày trả lương chưa rõ.', ['TL-02']]);
  expect((await writeAssessment(input())).map((point) => point.checkCodes)).toEqual([['TL-02']]);
});

test('UTCID03: a point that grades severity is dropped', async () => {
  aiSays(['Đây là rủi ro lớn nhất của hợp đồng.', ['TL-02']]);
  expect(await writeAssessment(input())).toEqual([]);
});

test('UTCID04: a point that calls something a violation is kept only when it cites a violation result', async () => {
  aiSays(['Ngày trả lương chưa rõ là vi phạm.', ['TL-02']], ['Mức khấu trừ lương là vi phạm.', ['TL-04']]);
  expect((await writeAssessment(input())).map((point) => point.checkCodes)).toEqual([['TL-04']]);
});

test('UTCID05: a point that says the contract favours one party needs a negotiable result', async () => {
  aiSays(['Điều khoản lương có lợi cho công ty.', ['TL-02']]);
  expect(await writeAssessment(input())).toEqual([]);
  const balance = result({ code: 'CD-03', group: 'balance', title: 'Chỉ công ty được đơn phương chấm dứt' });
  aiSays(['Điều khoản chấm dứt có lợi cho công ty.', ['CD-03']]);
  expect(await writeAssessment(input({ results: [...RESULTS, balance] }))).toEqual([
    { text: 'Điều khoản chấm dứt có lợi cho công ty.', checkCodes: ['CD-03'] },
  ]);
});

test('UTCID06: a point about an expert question is kept without the question code', async () => {
  aiSays(['Nên hỏi luật sư về việc chấm dứt không báo trước.', ['CG-1', 'TL-02']]);
  const points = await writeAssessment(input({ referrals: [{ clauseIndex: 3, concern: 'Công ty có được chấm dứt không báo trước?' }] }));
  expect(points).toEqual([{ text: 'Nên hỏi luật sư về việc chấm dứt không báo trước.', checkCodes: ['TL-02'] }]);
  expect(generateJson.mock.calls[0][0]).toContain('[CG-1] Câu hỏi cho chuyên gia, chưa phải kết luận');
});

test('UTCID07: at most four points are kept', async () => {
  aiSays(...Array.from({ length: 6 }, (_, i) => [`Ý ${i + 1} về ngày trả lương.`, ['TL-02']]));
  expect(await writeAssessment(input())).toHaveLength(4);
});

test('UTCID08: a passed check is not offered as in order when another result on its topic failed, and personal data is masked', async () => {
  const redactor = createRedactor('Liên hệ 0901234567', ['phone']);
  aiSays(['Ngày trả lương chưa rõ.', ['TL-02']]);
  await writeAssessment(input({ redactor, problemOf: () => ['Gọi số 0901234567 để hỏi.'] }));
  const prompt = generateJson.mock.calls[0][0];
  const passed = prompt.slice(prompt.indexOf('Passed checks:'));
  expect(passed).not.toContain('[TL-01]');
  expect(passed).toContain('[LD-01] Đạt | Có công việc và địa điểm làm việc');
  expect(prompt).not.toContain('0901234567');
});

test('UTCID09: an AI answer that is invalid twice fails the assessment', async () => {
  generateJson.mockResolvedValue({ wrong: true });
  await expect(writeAssessment(input())).rejects.toMatchObject({
    message: 'AI trả về kết quả kiểm tra không hợp lệ. Vui lòng thử lại.',
    statusCode: 500,
  });
});
