// Unit test cases for PIPE-05 evaluateContract (UTCID01–UTCID10 in the test-case sheet).
// The real labor playbooks are evaluated against hand-made evidence; only the lookup that
// confirms the cited law articles exist in the legal knowledge base is a fake.
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'evaluation-test-access';
process.env.JWT_REFRESH_SECRET = 'evaluation-test-refresh';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
let articleStatus = 'verified';
jest.mock('../dist/services/playbook/playbook.service', () => ({
  ...jest.requireActual('../dist/services/playbook/playbook.service'),
  verifyPlaybookArticleRefs: jest.fn(async (refs) => refs.map(({ ref }) => ({ ref, status: articleStatus, chunkId: 'chunk-law-1' }))),
}));
const { playbook } = require('./helpers/playbook');
const { getClausePlaybook } = playbook;
const { evaluateContract } = require('../dist/services/playbook/playbookEvaluation.service');

const CLAUSES = [
  { index: 0, startOffset: 0, text: 'HỢP ĐỒNG LAO ĐỘNG', clauseTypes: ['parties'] },
  { index: 1, startOffset: 20, text: 'Điều 1. Công việc: nhân viên kinh doanh.', clauseTypes: ['subject_scope'] },
  { index: 2, startOffset: 70, text: 'Điều 2. Mức lương 15.000.000 đồng, trả vào ngày 05 hằng tháng.', clauseTypes: ['wages'] },
];
const stated = (key, value, quote = String(value)) => ({ key, state: 'stated', value, quote, clauseIndex: 2, startOffset: 80, endOffset: 80 + quote.length });
/** Evidence of the wages clause with these fields (others absent), plus optional facts and coverage. */
function evidenceWith(fields = {}, { facts = {}, clauseCoverage = {} } = {}) {
  return {
    playbooks: [{ playbook: getClausePlaybook('wages'), clauseIndexes: [2], fields }],
    contractFields: {},
    facts,
    clauseCoverage,
  };
}
const clearWages = {
  wage_amount: stated('wage_amount', '15.000.000 đồng'),
  pay_schedule: stated('pay_schedule', 'ngày 05 hằng tháng'),
};
const evaluate = (evidence, extra = {}) =>
  evaluateContract({ contractType: 'labor', userParty: 'employee', clauses: CLAUSES, evidence, playbook, ...extra });
const resultOf = (evaluation, code) => evaluation.results.find((result) => result.code === code);

beforeEach(() => {
  articleStatus = 'verified';
});

test('UTCID01: a wage clause stating the amount and the pay date passes both clarity checks', async () => {
  const evaluation = await evaluate(evidenceWith(clearWages));
  expect(resultOf(evaluation, 'TL-01')).toMatchObject({ outcome: 'passed', observed: '15.000.000 đồng', clauseIndex: 2 });
  expect(resultOf(evaluation, 'TL-02').outcome).toBe('passed');
});

test('UTCID02: a missing pay date fails the clarity check, flagged when no reference article is found', async () => {
  const withReference = await evaluate(evidenceWith({ wage_amount: clearWages.wage_amount }));
  const failed = resultOf(withReference, 'TL-02');
  expect(failed).toMatchObject({ outcome: 'failed', label: 'Chưa rõ ràng', clauseIndex: 2 });
  expect(failed.noVerifiedLegalBasis).toBeUndefined();
  articleStatus = 'not_found';
  const withoutReference = await evaluate(evidenceWith({ wage_amount: clearWages.wage_amount }));
  expect(resultOf(withoutReference, 'TL-02')).toMatchObject({ outcome: 'failed', noVerifiedLegalBasis: true, legalArticles: [] });
});

test('UTCID03: a pay date with vague wording fails and names the vague term', async () => {
  const evaluation = await evaluate(evidenceWith({ ...clearWages, pay_schedule: stated('pay_schedule', 'trong thời gian hợp lý') }));
  expect(resultOf(evaluation, 'TL-02')).toMatchObject({ outcome: 'failed', vagueTerm: 'hợp lý' });
});

test('UTCID04: a wage deduction above 30% is a violation with the verified article', async () => {
  const evaluation = await evaluate(evidenceWith({ ...clearWages, wage_deduction_percent: stated('wage_deduction_percent', 40, '40%') }));
  const result = resultOf(evaluation, 'TL-04');
  expect(result).toMatchObject({ outcome: 'failed', label: 'Vi phạm', observed: 40, limit: 30, limitKind: 'at_most' });
  expect(result.legalArticles.every((article) => article.status === 'verified')).toBe(true);
});

test('UTCID05: a deduction of exactly 30% is allowed', async () => {
  const evaluation = await evaluate(evidenceWith({ ...clearWages, wage_deduction_percent: stated('wage_deduction_percent', 30, '30%') }));
  expect(resultOf(evaluation, 'TL-04')).toMatchObject({ outcome: 'passed', observed: 30, limit: 30 });
});

test('UTCID06: a violation whose law article is not in the knowledge base is reported as unverified', async () => {
  articleStatus = 'not_found';
  const evaluation = await evaluate(evidenceWith({ ...clearWages, wage_deduction_percent: stated('wage_deduction_percent', 40, '40%') }));
  expect(resultOf(evaluation, 'TL-04')).toMatchObject({
    outcome: 'unverified', label: 'Chưa xác minh được', reason: 'Điều luật làm căn cứ chưa xác minh được trong kho luật.',
  });
});

test('UTCID07: a deduction value that could not be confirmed is not checked', async () => {
  const evaluation = await evaluate(evidenceWith({
    ...clearWages,
    wage_deduction_percent: { key: 'wage_deduction_percent', state: 'uncertain', uncertainReason: 'value_not_supported' },
  }));
  expect(resultOf(evaluation, 'TL-04')).toMatchObject({
    outcome: 'not_checked', label: 'Không kiểm tra được', reason: 'Không xác minh được thông tin trích từ hợp đồng.',
  });
});

test('UTCID08: a wage in foreign currency depends on whether the employee is Vietnamese', async () => {
  const fields = { ...clearWages, wage_in_foreign_currency: stated('wage_in_foreign_currency', true, 'trả bằng đô la Mỹ') };
  const unknown = await evaluate(evidenceWith(fields));
  expect(resultOf(unknown, 'TL-03')).toMatchObject({ outcome: 'unverified', reason: 'Chưa xác định được: employee_is_vietnamese.' });
  const foreigner = await evaluate(evidenceWith(fields, { facts: { employee_is_vietnamese: { fact: 'employee_is_vietnamese', value: false } } }));
  expect(resultOf(foreigner, 'TL-03').outcome).toBe('not_applicable');
});

test('UTCID09: a required clause is missing unless another clause covers its topic', async () => {
  const missing = await evaluate(evidenceWith(clearWages));
  expect(resultOf(missing, 'LD-05')).toMatchObject({ outcome: 'failed', group: 'completeness', label: 'Thiếu nội dung' });
  const covered = await evaluate(evidenceWith(clearWages, {
    clauseCoverage: { social_insurance: { clauseIndex: 2, quote: 'đóng bảo hiểm xã hội', startOffset: 90, endOffset: 110 } },
  }));
  expect(resultOf(covered, 'LD-05')).toMatchObject({ outcome: 'passed', clauseIndex: 2 });
  expect(resultOf(covered, 'LD-03').outcome).toBe('passed');
});

test('UTCID10: the coverage counts every outcome and lists clause types without a playbook', async () => {
  const evaluation = await evaluate(evidenceWith({ wage_amount: clearWages.wage_amount }));
  const { coverage, results } = evaluation;
  const count = (outcome) => results.filter((result) => result.outcome === outcome).length;
  expect(coverage).toMatchObject({
    checks: results.length,
    passed: count('passed'),
    failed: count('failed'),
    notApplicable: count('not_applicable'),
    notChecked: count('not_checked'),
    unverified: count('unverified'),
  });
  expect(coverage.passed + coverage.failed + coverage.notApplicable + coverage.notChecked + coverage.unverified).toBe(coverage.checks);
  expect(coverage.clauseTypesWithoutPlaybook).toEqual(
    ['parties', 'subject_scope', 'wages'].filter((type) => !getClausePlaybook(type)),
  );
});
