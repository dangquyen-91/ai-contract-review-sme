// Unit test cases for PIPE-03 runPlaybookReview (UTCID01–UTCID11 in the test-case sheet).
// Evidence collection, check evaluation, the assessment writer, legal search and the AI model
// are replaced by fakes; saving findings, referrals, suggestions and coverage is real.
jest.mock('../dist/services/playbook/playbookEvidence.service', () => ({
  ...jest.requireActual('../dist/services/playbook/playbookEvidence.service'),
  collectContractEvidence: jest.fn(),
}));
jest.mock('../dist/services/playbook/playbookEvaluation.service', () => ({
  ...jest.requireActual('../dist/services/playbook/playbookEvaluation.service'),
  evaluateContract: jest.fn(),
}));
jest.mock('../dist/services/playbook/reviewAssessment.service', () => ({
  ...jest.requireActual('../dist/services/playbook/reviewAssessment.service'),
  writeAssessment: jest.fn(),
}));
jest.mock('../dist/services/legal/legalRetrieval.service', () => ({
  ...jest.requireActual('../dist/services/legal/legalRetrieval.service'),
  searchLegalChunks: jest.fn(),
}));
const {
  start, stop, segmentedContract, personal, expectError, llm, ContractModel, ContractVersionModel, RiskFindingModel, ClauseModel,
  mongoose,
} = require('./helpers/segmented');
const { collectContractEvidence } = require('../dist/services/playbook/playbookEvidence.service');
const { evaluateContract } = require('../dist/services/playbook/playbookEvaluation.service');
const { writeAssessment } = require('../dist/services/playbook/reviewAssessment.service');
const { searchLegalChunks } = require('../dist/services/legal/legalRetrieval.service');
const { runPlaybookReview } = require('../dist/services/playbook/playbookReview.service');

beforeAll(start);
afterAll(stop);

const WAGE_QUOTE = 'trả chậm nhất vào ngày 05 hằng tháng';
const TERMINATION_QUOTE = 'đơn phương chấm dứt hợp đồng bất cứ lúc nào mà không cần báo trước';
const coverage = (fields = {}) => ({
  checks: 3, passed: 1, failed: 1, notApplicable: 0, notChecked: 0, unverified: 0, clauseTypesWithoutPlaybook: [], ...fields,
});
const check = (fields) => ({
  group: 'clarity', outcome: 'failed', label: 'Chưa rõ ràng', evidence: [], fields: {}, facts: [],
  basis: { kind: 'practice', statement: 'Thời điểm trả lương nên được nêu rõ.' }, legalArticles: [],
  whyItMatters: 'Không rõ thời điểm trả lương thì khó đòi khi trả chậm.', ...fields,
});
/** A failed check on the wage clause, quoting it. */
const wageCheck = (ctx) => check({
  code: 'LD-WAGE-DATE',
  title: 'Thời điểm trả lương chưa rõ',
  clauseIndex: 2,
  vagueTerm: 'chậm nhất',
  suggestion: 'Lương được trả vào ngày 05 hằng tháng.',
  evidence: [{ key: 'pay_date', state: 'stated', clauseIndex: 2, quote: WAGE_QUOTE, ...spanOf(ctx, 2, WAGE_QUOTE) }],
});
function spanOf(ctx, index, quote) {
  const clause = ctx.clauses[index];
  const start = clause.startOffset + clause.text.indexOf(quote);
  return { startOffset: start, endOffset: start + quote.length };
}
const evaluation = (results, fields = {}) => ({ results, documentFindings: [], coverage: coverage(), ...fields });
const noEvidence = { playbooks: [], contractFields: {} };

/** The fake AI answers by the kind of request in the prompt. */
function aiAnswers({ concerns = [], checks, suggestions = [] } = {}) {
  llm.generateJson.mockImplementation(async (prompt) => {
    if (prompt.startsWith('You assist a lawyer')) return { concerns };
    if (prompt.startsWith('You check questions')) return { checks: checks ?? concerns.map((_, id) => ({ id, answeredByContract: false, excerpt: 1 })) };
    if (prompt.startsWith('You draft fixes')) return { suggestions };
    throw new Error(`Unexpected prompt: ${prompt.slice(0, 40)}`);
  });
}
const findingsOf = async (ctx) =>
  (await RiskFindingModel.find({ contractVersionId: ctx.version._id, reviewId: ctx.reviewId })).map((finding) => finding.toObject());
const versionOf = (ctx) => ContractVersionModel.findById(ctx.version._id).lean();
// No release id: the review uses the active playbook release.
const run = (ctx, ...rest) => runPlaybookReview(ctx.space.id, ctx.contract.id, String(ctx.reviewId), undefined, ...rest);

beforeEach(() => {
  collectContractEvidence.mockResolvedValue(noEvidence);
  writeAssessment.mockResolvedValue([{ text: 'Hợp đồng có một điểm chưa rõ về ngày trả lương.', checkCodes: ['LD-WAGE-DATE'] }]);
  searchLegalChunks.mockResolvedValue({ matches: [], status: 'ok' });
  aiAnswers();
});

test('UTCID01: a failed check is saved as a finding with its proposed revision and the version is marked reviewed', async () => {
  const ctx = await segmentedContract();
  evaluateContract.mockResolvedValue(evaluation([wageCheck(ctx)]));
  aiAnswers({ suggestions: [{ id: 'LD-WAGE-DATE', originalText: 'trả chậm nhất vào ngày 05', revisedText: 'trả vào ngày 05', reason: 'Nêu rõ ngày trả lương.' }] });
  const progress = [];
  const result = await run(ctx, undefined, (stage) => progress.push(stage));
  const [finding] = await findingsOf(ctx);
  expect(finding).toMatchObject({
    findingType: 'clause_risk', checkCode: 'LD-WAGE-DATE', outcome: 'failed', detectedBy: 'playbook',
    clauseId: ctx.clauses[2]._id,
    problem: [`"${WAGE_QUOTE}" dùng cụm từ "chậm nhất", không cho biết cụ thể.`],
    proposedRevision: { originalText: 'trả chậm nhất vào ngày 05', revisedText: 'trả vào ngày 05', reason: 'Nêu rõ ngày trả lương.' },
  });
  expect(progress).toEqual(['collecting_evidence', 'evaluating_checks', 'preparing_suggestions', 'saving_findings']);
  expect(result.issueCounts.total).toBe(1);
  expect(await versionOf(ctx)).toMatchObject({
    riskDetectionStatus: 'completed',
    overallAssessment: ['Hợp đồng có một điểm chưa rõ về ngày trả lương.'],
    assessmentSources: [{ pointIndex: 0, checkCodes: ['LD-WAGE-DATE'] }],
  });
  expect((await ContractModel.findById(ctx.contract._id)).status).toBe('reviewed');
});

test('UTCID02: a missing required clause becomes a missing-clause finding with a new clause to insert', async () => {
  const ctx = await segmentedContract();
  evaluateContract.mockResolvedValue(evaluation([
    check({ code: 'LD-05', group: 'completeness', label: 'Thiếu nội dung', title: 'Hợp đồng phải có điều khoản về bảo hiểm xã hội, y tế, thất nghiệp' }),
  ]));
  aiAnswers({ suggestions: [{ id: 'LD-05', originalText: null, revisedText: 'Điều 4. Hai bên tham gia bảo hiểm xã hội theo quy định.' }] });
  await run(ctx);
  const [finding] = await findingsOf(ctx);
  expect(finding).toMatchObject({
    findingType: 'missing_clause', checkCode: 'LD-05', clauseId: null,
    problem: ['Không tìm thấy điều khoản nào về bảo hiểm xã hội, y tế, thất nghiệp trong hợp đồng.'],
    proposedRevision: { revisedText: 'Điều 4. Hai bên tham gia bảo hiểm xã hội theo quy định.' },
  });
  expect(finding.expectedClauseType).toBe('social_insurance');
  expect(finding.proposedRevision.originalText).toBeUndefined();
});

test('UTCID03: a point the AI raises for an expert is saved as a referral with a reference article', async () => {
  const ctx = await segmentedContract();
  evaluateContract.mockResolvedValue(evaluation([wageCheck(ctx)]));
  const chunkId = new mongoose.Types.ObjectId().toString();
  searchLegalChunks.mockResolvedValue({
    status: 'ok',
    matches: [[{ chunkId, citationLabel: 'Bộ luật Lao động 2019', articleRef: 'Điều 36', chunkText: 'Người sử dụng lao động có quyền đơn phương chấm dứt...', score: 0.8 }]],
  });
  aiAnswers({ concerns: [{ clauseIndex: 3, quote: TERMINATION_QUOTE, concern: 'Công ty có được chấm dứt hợp đồng mà không báo trước không?' }] });
  await run(ctx);
  const referral = (await findingsOf(ctx)).find((finding) => finding.findingType === 'referral');
  expect(referral).toMatchObject({
    outcome: 'referral', label: 'Đề nghị chuyên gia xem xét', clauseId: ctx.clauses[3]._id,
    title: 'Công ty có được chấm dứt hợp đồng mà không báo trước không?',
    evidence: [expect.objectContaining({ quote: TERMINATION_QUOTE, clauseIndex: 3 })],
    legalBasis: [expect.objectContaining({ text: 'Điều luật có thể liên quan (tham khảo): Bộ luật Lao động 2019, Điều 36', role: 'reference' })],
  });
});

test('UTCID04: AI points that repeat a reported issue or state a legal conclusion are dropped', async () => {
  const ctx = await segmentedContract();
  evaluateContract.mockResolvedValue(evaluation([wageCheck(ctx)]));
  aiAnswers({
    concerns: [
      { clauseIndex: 2, quote: WAGE_QUOTE, concern: 'Ngày trả lương có rõ không?' },
      { clauseIndex: 3, quote: TERMINATION_QUOTE, concern: 'Điều khoản này trái pháp luật theo Điều 36 Bộ luật Lao động?' },
    ],
  });
  await run(ctx);
  expect((await findingsOf(ctx)).filter((finding) => finding.findingType === 'referral')).toHaveLength(0);
  expect(searchLegalChunks).not.toHaveBeenCalled();
});

test('UTCID05: passed and unchecked items go to the coverage, not to the findings', async () => {
  const ctx = await segmentedContract();
  evaluateContract.mockResolvedValue(evaluation(
    [
      check({ code: 'LD-01', outcome: 'passed', title: 'Có công việc và địa điểm làm việc' }),
      check({ code: 'LD-X', outcome: 'not_checked', title: 'Mức phạt vi phạm', reason: 'Không đọc chắc được mức phạt.' }),
    ],
    { coverage: coverage({ passed: 1, failed: 0, notChecked: 1 }) },
  ));
  const { checkCoverage } = await run(ctx);
  expect(await findingsOf(ctx)).toHaveLength(0);
  expect(checkCoverage.passedItems).toEqual([{ code: 'LD-01', title: 'Có công việc và địa điểm làm việc' }]);
  expect(checkCoverage.notCheckedItems).toEqual([{ code: 'LD-X', title: 'Mức phạt vi phạm', reason: 'Không đọc chắc được mức phạt.' }]);
});

test('UTCID06: when the AI writing steps fail the review still completes with the standard assessment', async () => {
  const ctx = await segmentedContract();
  evaluateContract.mockResolvedValue(evaluation([wageCheck(ctx)]));
  llm.generateJson.mockRejectedValue(new Error('LLM service is temporarily unavailable'));
  writeAssessment.mockRejectedValue(new Error('LLM service is temporarily unavailable'));
  await run(ctx);
  const findings = await findingsOf(ctx);
  expect(findings).toHaveLength(1);
  expect(findings[0].proposedRevision).toBeUndefined();
  expect(await versionOf(ctx)).toMatchObject({
    riskDetectionStatus: 'completed',
    overallAssessment: ['Phát hiện 1 vấn đề: 1 chưa rõ ràng.'],
  });
});

test('UTCID07: a contract of another account is not found', async () => {
  const ctx = await segmentedContract();
  const stranger = await personal();
  await expectError(runPlaybookReview(stranger.id, ctx.contract.id, String(ctx.reviewId)), 'Không tìm thấy hợp đồng.', 404);
});

test('UTCID08: a contract that was not split into clauses is rejected', async () => {
  const ctx = await segmentedContract({ version: { segmentationStatus: 'pending' } });
  await expectError(run(ctx), 'Hợp đồng chưa được tách điều khoản.', 400);
});

test('UTCID09: a version without clauses fails the stage and restores the contract status', async () => {
  const ctx = await segmentedContract({ clauses: [] });
  await expectError(run(ctx), 'Hợp đồng không có điều khoản để rà soát.', 400);
  expect(await versionOf(ctx)).toMatchObject({ riskDetectionStatus: 'failed', riskDetectionError: 'Hợp đồng không có điều khoản để rà soát.' });
  expect((await ContractModel.findById(ctx.contract._id)).status).not.toBe('processing');
});

test('UTCID10: a version already being checked by another review is rejected', async () => {
  const ctx = await segmentedContract({
    version: { riskDetectionStatus: 'processing', riskDetectionStartedAt: new Date(), riskDetectionReviewId: new mongoose.Types.ObjectId() },
  });
  await expectError(run(ctx), 'Hợp đồng đang được phân tích bởi một yêu cầu khác.', 409);
});

test('UTCID11: running the stage again for the same review replaces its earlier findings', async () => {
  const ctx = await segmentedContract();
  evaluateContract.mockResolvedValue(evaluation([wageCheck(ctx)]));
  await run(ctx);
  const first = await findingsOf(ctx);
  await run(ctx);
  const second = await findingsOf(ctx);
  expect(second).toHaveLength(1);
  expect(String(second[0]._id)).not.toBe(String(first[0]._id));
  expect(await ClauseModel.countDocuments({ reviewId: ctx.reviewId })).toBe(4);
});
