// Unit test cases for PROC-03 segmentClauses (UTCID01–UTCID07 in the test-case sheet).
jest.mock('../dist/services/analysis/summaryGrounding.service', () => ({
  ...jest.requireActual('../dist/services/analysis/summaryGrounding.service'),
  groundClauseSummaries: jest.fn(async () => new Map()),
}));
const h = require('./helpers/contracts');
const { segmentClauses } = require('../dist/services/analysis/clause.service');
const { groundClauseSummaries } = require('../dist/services/analysis/summaryGrounding.service');
const { ClauseModel } = require('../dist/models/clause.model');
const { RiskFindingModel } = require('../dist/models/riskFinding.model');

beforeAll(async () => {
  await h.start();
});
afterAll(h.stop);
beforeEach(() => {
  jest.clearAllMocks();
  // LABOR_TEXT has a preamble and four articles: wages is article 3 (section 3).
  h.llm.generateJson.mockImplementation(async (prompt) => ({
    sections: [...prompt.matchAll(/\[section (\d+)\]/g)].map(([, id]) => ({
      sectionId: Number(id), category: id === '3' ? 'wages' : 'other', summary: `Phần ${id} của hợp đồng.`,
    })),
  }));
});

async function reviewing(fields = {}) {
  const w = await h.business();
  const { contract, version } = await h.addContract(w, fields);
  const review = await h.runningReview(w, contract, version);
  return { w, contract, version, review, run: () => segmentClauses(w.id, contract.id, review.id) };
}

test('UTCID01: the clauses of the current version are stored for the review', async () => {
  const { contract, version, review, run } = await reviewing();
  const clauses = await run();
  expect(clauses.map((c) => [c.index, c.clauseTypeId.code])).toEqual([[0, 'other'], [1, 'other'], [2, 'other'], [3, 'wages'], [4, 'other']]);
  expect(clauses[3]).toMatchObject({ title: 'Điều 3. Mức lương: 15.000.000 đồng mỗi tháng, trả vào ngày 05 hằng tháng.', summary: 'Phần 3 của hợp đồng.' });
  expect(String(clauses[0].reviewId)).toBe(review.id);
  expect(await h.ContractVersionModel.findById(version._id).lean())
    .toMatchObject({ segmentationStatus: 'completed', summaryStatus: 'pending', riskDetectionStatus: 'pending' });
  expect((await h.ContractModel.findById(contract._id).lean()).status).toBe('uploaded');
});

test('UTCID02: a summary checked against the clause text replaces the AI summary', async () => {
  const { run } = await reviewing();
  groundClauseSummaries.mockResolvedValueOnce(new Map([[3, { summary: 'Lương 15 triệu đồng, trả ngày 05.', kind: 'ai_verified' }]]));
  const clauses = await run();
  expect(clauses[3]).toMatchObject({ summary: 'Lương 15 triệu đồng, trả ngày 05.', summaryKind: 'ai_verified' });
  expect(clauses[1].summaryKind).toBeUndefined();
});

test('UTCID03: running again replaces the clauses and risk findings of the same review', async () => {
  const { version, review, run } = await reviewing();
  await run();
  await RiskFindingModel.collection.insertOne({ contractVersionId: version._id, reviewId: review._id });
  await run();
  expect(await ClauseModel.countDocuments({ contractVersionId: version._id, reviewId: review._id })).toBe(5);
  expect(await RiskFindingModel.countDocuments({ contractVersionId: version._id })).toBe(0);
});

test('UTCID04: a contract of another organization is not found', async () => {
  const { contract, review } = await reviewing();
  const other = await h.business('Công ty Khác');
  await h.expectError(segmentClauses(other.id, contract.id, review.id), 'Không tìm thấy hợp đồng.', 404);
});

test('UTCID05: a contract whose text was not extracted cannot be split', async () => {
  const { run } = await reviewing({ version: { extractionStatus: 'processing' } });
  await h.expectError(run(), 'Hợp đồng chưa được đọc nội dung.', 400);
});

test('UTCID06: clauses are not split twice at the same time', async () => {
  const { version, run } = await reviewing();
  await h.ContractVersionModel.updateOne({ _id: version._id }, {
    segmentationStatus: 'processing', segmentationStartedAt: new Date(), segmentationReviewId: h.missingId(),
  });
  await h.expectError(run(), 'Hợp đồng đang được rà soát. Vui lòng chờ hoàn tất.', 409);
  expect(h.llm.generateJson).not.toHaveBeenCalled();
});

test('UTCID07: an AI failure is saved on the version and the contract status is restored', async () => {
  const { contract, version, run } = await reviewing({ status: 'reviewed' });
  h.llm.generateJson.mockResolvedValue({ sections: 'invalid' });
  await h.expectError(run(), 'AI trả về kết quả phân loại điều khoản không hợp lệ. Vui lòng thử lại.', 500);
  expect(await h.ContractVersionModel.findById(version._id).lean()).toMatchObject({
    segmentationStatus: 'failed', segmentationError: 'AI trả về kết quả phân loại điều khoản không hợp lệ. Vui lòng thử lại.',
  });
  expect((await h.ContractModel.findById(contract._id).lean()).status).toBe('reviewed');
  expect(await ClauseModel.countDocuments({ contractVersionId: version._id })).toBe(0);
});
