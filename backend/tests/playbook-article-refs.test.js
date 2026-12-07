// Unit test cases for LEGAL-03 verifyPlaybookArticleRefs (UTCID01–UTCID06 in the test-case sheet).
const { start, stop, LegalSourceModel, LegalKnowledgeChunkModel } = require('./helpers/legal');
const { verifyPlaybookArticleRefs } = require('../dist/services/playbook/playbook.service');

beforeAll(start);
afterAll(stop);
let labor;
beforeAll(async () => {
  labor = await LegalSourceModel.create({ code: 'labor_code_2019', title: 'Bộ luật Lao động 2019', sourceType: 'law', citationLabel: 'BLLĐ 2019' });
  await LegalKnowledgeChunkModel.insertMany([
    { legalSourceId: labor._id, order: 0, articleRef: 'Điều 20', articleNumber: 20, clauseFrom: 1, clauseTo: 2, chunkText: 'Điều 20. Hợp đồng xác định thời hạn có thời hạn không quá  36 tháng.' },
    { legalSourceId: labor._id, order: 1, articleRef: 'Điều 20', articleNumber: 20, clauseFrom: 3, clauseTo: 3, chunkText: 'Điều 20 khoản 3. Khi hợp đồng hết hạn mà người lao động vẫn tiếp tục làm việc.' },
  ]);
});
const ref = (fields) => ({ checkCode: 'TH-04', ref: { sourceCode: 'labor_code_2019', article: 20, verifyText: 'không quá 36 tháng', ...fields } });

test('UTCID01: a citation whose wording is in the article is verified with the chunk', async () => {
  const [result] = await verifyPlaybookArticleRefs([ref({ clause: 1 })]);
  expect(result).toMatchObject({ checkCode: 'TH-04', status: 'verified' });
  expect(result.chunkId).toBeDefined();
});

test('UTCID02: the wording must be found in the clause that is cited', async () => {
  const [result] = await verifyPlaybookArticleRefs([ref({ clause: 3 })]);
  expect(result.status).toBe('anchor_not_found');
});

test('UTCID03: a wording that is not in the article is not verified', async () => {
  expect((await verifyPlaybookArticleRefs([ref({ verifyText: 'không quá 60 tháng' })]))[0].status).toBe('anchor_not_found');
});

test('UTCID04: an article missing from the stored law is reported', async () => {
  expect((await verifyPlaybookArticleRefs([ref({ article: 999 })]))[0].status).toBe('article_not_found');
});

test('UTCID05: a law that is not in force in the library is reported as unavailable', async () => {
  const [result] = await verifyPlaybookArticleRefs([{ checkCode: 'MB-01', ref: { sourceCode: 'commercial_law_2005', article: 50, verifyText: 'thanh toán' } }]);
  expect(result.status).toBe('source_unavailable');
  await LegalSourceModel.updateOne({ _id: labor._id }, { $set: { status: 'repealed' } });
  try {
    expect((await verifyPlaybookArticleRefs([ref({})]))[0].status).toBe('source_unavailable');
  } finally {
    await LegalSourceModel.updateOne({ _id: labor._id }, { $set: { status: 'in_force' } });
  }
});

test('UTCID06: no citation gives no result', async () => {
  expect(await verifyPlaybookArticleRefs([])).toEqual([]);
});
