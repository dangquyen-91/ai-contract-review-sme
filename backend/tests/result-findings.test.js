// Unit test cases for RES-02 listRiskFindings (UTCID01–UTCID06 in the test-case sheet).
const {
  start, stop, segmentedContract, completeReview, addFinding, personal, expectError, mongoose, RiskFindingModel,
} = require('./helpers/segmented');
const { LegalSourceModel } = require('../dist/models/legalSource.model');
const { LegalKnowledgeChunkModel } = require('../dist/models/legalKnowledgeChunk.model');
const { listRiskFindings } = require('../dist/services/analysis/risk.service');

beforeAll(start);
afterAll(stop);
const cite = (finding, citation) => RiskFindingModel.updateOne({ _id: finding._id }, { $push: { citations: citation } });
const list = (ctx, ...rest) => listRiskFindings(ctx.space.id, ctx.contract.id, ...rest);

test('UTCID01: findings are listed in contract order with the clause they point to', async () => {
  const ctx = await segmentedContract();
  await completeReview(ctx);
  await addFinding(ctx, { clauseIndex: 3, checkCode: 'CD-01', title: 'Chấm dứt không báo trước' });
  await addFinding(ctx, { clauseIndex: 2 });
  const findings = await list(ctx);
  expect(findings.map((finding) => finding.checkCode)).toEqual(['TL-02', 'CD-01']);
  expect(findings[0].clause).toMatchObject({ index: 2, startOffset: ctx.clauses[2].startOffset });
  expect(findings[0].citations).toEqual([]);
});

test('UTCID02: a finding about the whole contract has no clause', async () => {
  const ctx = await segmentedContract();
  await completeReview(ctx);
  await addFinding(ctx, { findingType: 'missing_clause', checkCode: 'LD-05', checkGroup: 'completeness', label: 'Thiếu nội dung', title: 'Thiếu bảo hiểm' });
  const [finding] = await list(ctx);
  expect(finding).toMatchObject({ findingType: 'missing_clause', clause: null });
});

test('UTCID03: a citation of a law article in the knowledge base is returned with the article text', async () => {
  const ctx = await segmentedContract();
  await completeReview(ctx);
  const source = await LegalSourceModel.create({
    code: 'labor_code_test', title: 'Bộ luật Lao động 2019', sourceType: 'law', citationLabel: 'BLLĐ 2019', documentNumber: '45/2019/QH14',
  });
  const chunk = await LegalKnowledgeChunkModel.create({ legalSourceId: source._id, order: 1, articleRef: 'Điều 97', chunkText: 'Người lao động được trả lương trực tiếp, đầy đủ, đúng hạn.' });
  const finding = await addFinding(ctx, { clauseIndex: 2 });
  await cite(finding, { legalKnowledgeChunkId: chunk._id, relevanceScore: 0.9 });
  const [listed] = await list(ctx);
  expect(listed.citations).toEqual([
    expect.objectContaining({ citationLabel: 'BLLĐ 2019', articleRef: 'Điều 97', relevanceScore: 0.9, inKnowledgeBase: true }),
  ]);
});

test('UTCID04: a citation whose article left the knowledge base is kept from its saved copy', async () => {
  const ctx = await segmentedContract();
  await completeReview(ctx);
  const finding = await addFinding(ctx, { clauseIndex: 2 });
  await cite(finding, {
    legalKnowledgeChunkId: new mongoose.Types.ObjectId(), relevanceScore: 0.7,
    citationLabel: 'BLLĐ 2019', sourceTitle: 'Bộ luật Lao động 2019', articleRef: 'Điều 97', chunkText: 'Trả lương đúng hạn.',
  });
  const [listed] = await list(ctx);
  expect(listed.citations).toEqual([expect.objectContaining({ articleRef: 'Điều 97', chunkText: 'Trả lương đúng hạn.', inKnowledgeBase: false })]);
});

test('UTCID05: a version without a completed review has no findings', async () => {
  const ctx = await segmentedContract();
  await addFinding(ctx, { clauseIndex: 2 });
  expect(await list(ctx)).toEqual([]);
});

test('UTCID06: a contract of another account is not found', async () => {
  const ctx = await segmentedContract();
  const stranger = await personal();
  await expectError(listRiskFindings(stranger.id, ctx.contract.id), 'Không tìm thấy hợp đồng.', 404);
});
