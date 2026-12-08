// Unit test cases for LEGAL-02 searchLegalChunks (UTCID01–UTCID08 in the test-case sheet).
// Atlas vector and text search are not available in the in-memory database, so the two
// aggregation searches are replaced by a fake that returns stored article chunks.
const { start, stop, llm, LegalSourceModel, LegalKnowledgeChunkModel, EMBEDDING_DIMENSIONS } = require('./helpers/legal');
const { searchLegalChunks } = require('../dist/services/legal/legalRetrieval.service');

beforeAll(start);
afterAll(stop);
let laborLaw, chunks;
beforeAll(async () => {
  laborLaw = await LegalSourceModel.create({ code: 'labor_code_2019', title: 'Bộ luật Lao động 2019', sourceType: 'law', citationLabel: 'BLLĐ 2019', documentNumber: '45/2019/QH14' });
  chunks = await LegalKnowledgeChunkModel.insertMany([20, 35, 97].map((article, order) => ({
    legalSourceId: laborLaw._id, order, articleRef: `Điều ${article}`, articleNumber: article, chunkText: `Nội dung Điều ${article} Bộ luật Lao động.`,
  })));
});
let aggregate;
beforeEach(() => {
  llm.embedTexts.mockReset();
  llm.embedTexts.mockImplementation(async (texts) => texts.map(() => Array(EMBEDDING_DIMENSIONS).fill(0.1)));
  aggregate = jest.spyOn(LegalKnowledgeChunkModel, 'aggregate');
});
afterEach(() => aggregate.mockRestore());
/** Fake search results: `vector` and `text` are chunk indexes in rank order, or an Error. */
function searchReturns({ vector = [], text = [] }) {
  aggregate.mockImplementation((pipeline) => {
    const result = pipeline[0].$vectorSearch ? vector : text;
    if (result instanceof Error) return Promise.reject(result);
    return Promise.resolve(result.map((index) => chunks[index].toObject()));
  });
}

test('UTCID01: vector and text results are fused, ranked and returned with their source', async () => {
  searchReturns({ vector: [0, 1], text: [1, 2] });
  const result = await searchLegalChunks(['thời hạn hợp đồng'], 2, { legalSourceCodes: ['labor_code_2019'] });
  expect(result).toMatchObject({ status: 'ok', scope: 'profile', missingSources: [] });
  const [matches] = result.matches;
  expect(matches.map((match) => match.articleRef)).toEqual(['Điều 35', 'Điều 20']);
  expect(matches[0]).toMatchObject({
    chunkId: chunks[1].id, legalSourceId: laborLaw.id, citationLabel: 'BLLĐ 2019', sourceTitle: 'Bộ luật Lao động 2019', retrievers: ['vector', 'text'],
  });
  expect(matches[0].score).toBeCloseTo((1 / 62 + 1 / 61) / (2 / 61), 6);
  expect(matches[1].score).toBeLessThan(matches[0].score);
});

test('UTCID02: each query gets its own list of results', async () => {
  searchReturns({ vector: [2], text: [] });
  const result = await searchLegalChunks(['tiền lương', 'thời giờ làm việc'], 3);
  expect(result.matches).toHaveLength(2);
  expect(llm.embedTexts).toHaveBeenCalledWith(['tiền lương', 'thời giờ làm việc'], expect.objectContaining({ taskType: 'RETRIEVAL_QUERY' }));
});

test('UTCID03: when vector search fails the text results are used and the search is degraded', async () => {
  searchReturns({ vector: new Error('vector index missing'), text: [2] });
  const result = await searchLegalChunks(['trả lương'], 2);
  expect(result.status).toBe('degraded');
  expect(result.matches[0].map((match) => [match.articleRef, match.retrievers])).toEqual([['Điều 97', ['text']]]);
});

test('UTCID04: when both searches fail the search is unavailable and returns no citation', async () => {
  searchReturns({ vector: new Error('vector down'), text: new Error('text down') });
  expect(await searchLegalChunks(['trả lương'], 2)).toEqual({ matches: [[]], status: 'unavailable', scope: 'all_sources', missingSources: [] });
});

test('UTCID05: without any law in force there is nothing to search', async () => {
  await LegalSourceModel.updateOne({ _id: laborLaw._id }, { $set: { status: 'repealed' } });
  try {
    expect(await searchLegalChunks(['trả lương'], 2)).toEqual({ matches: [[]], status: 'no_sources', scope: 'none', missingSources: [] });
    expect(aggregate).not.toHaveBeenCalled();
  } finally {
    await LegalSourceModel.updateOne({ _id: laborLaw._id }, { $set: { status: 'in_force' } });
  }
});

test('UTCID06: no query gives no result', async () => {
  expect(await searchLegalChunks([], 4)).toEqual({ matches: [], status: 'ok' });
});

test('UTCID07: a cancelled search is reported to the caller instead of returning no citation', async () => {
  const controller = new AbortController();
  llm.embedTexts.mockImplementation(async () => { controller.abort(); throw Object.assign(new Error('aborted'), { name: 'AbortError' }); });
  searchReturns({ text: new Error('text cancelled') });
  await expect(searchLegalChunks(['trả lương'], 2, { signal: controller.signal })).rejects.toThrow();
});

test('UTCID08: only the requested number of best results is kept, with the missing laws named', async () => {
  searchReturns({ vector: [0, 1, 2], text: [2, 1, 0] });
  const result = await searchLegalChunks(['hợp đồng'], 1, { legalSourceCodes: ['labor_code_2019', 'decree_145_2020'] });
  expect(result).toMatchObject({ status: 'ok', scope: 'partial', missingSources: ['decree_145_2020'] });
  expect(result.matches[0]).toHaveLength(1);
});
