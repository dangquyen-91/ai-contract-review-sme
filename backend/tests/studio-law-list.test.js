// Unit test cases for DRF-19 listStudioLaws (UTCID01–UTCID08 in the test-case sheet).
const { start, stop } = require('./helpers/drafts');
const { LegalSourceModel } = require('../dist/models/legalSource.model');
const { LegalKnowledgeChunkModel } = require('../dist/models/legalKnowledgeChunk.model');
const { listStudioLaws } = require('../dist/services/drafting/studioLegalSources.service');

beforeAll(start);
afterAll(stop);
const DAY = 24 * 60 * 60 * 1000;
let sequence = 0;
/** A legal source with `chunks` article chunks; `tag` is put in the title to search a test's own sources. */
async function law(tag, { chunks = 1, code = `law_${++sequence}`, ...fields } = {}) {
  const source = await LegalSourceModel.create({
    code, title: `Văn bản ${tag} ${sequence}`, documentNumber: `${sequence}/2026/QH15`, sourceType: 'law', citationLabel: `VB ${sequence}`,
    issuedDate: new Date(Date.now() - sequence * DAY), ...fields,
  });
  for (let i = 0; i < chunks; i++) await LegalKnowledgeChunkModel.create({ legalSourceId: source._id, order: i + 1, articleRef: `Điều ${i + 1}`, chunkText: `Nội dung điều ${i + 1}.` });
  return source;
}
const query = (fields = {}) => ({ q: '', page: 1, ...fields });
const codes = (result) => result.items.map((item) => item.code);

test('UTCID01: sources in force with readable articles are listed, the most recently issued first', async () => {
  const older = await law('alpha', { issuedDate: new Date('2020-01-01') });
  const newer = await law('alpha', { issuedDate: new Date('2024-01-01') });
  const result = await listStudioLaws(query({ q: 'alpha' }));
  expect(codes(result)).toEqual([newer.code, older.code]);
  expect(result.items[0]).toMatchObject({ id: newer.id, title: newer.title, documentNumber: newer.documentNumber, citationLabel: newer.citationLabel, status: 'in_force' });
  expect(result).toMatchObject({ total: 2, page: 1, pages: 1 });
});

test('UTCID02: sources without articles, repealed, not yet effective, still ingesting or templates are left out', async () => {
  const ready = await law('beta');
  await law('beta', { chunks: 0 });
  await law('beta', { status: 'repealed' });
  await law('beta', { effectiveDate: new Date(Date.now() + 30 * DAY) });
  await law('beta', { ingestion: { status: 'running', totalChunks: 10, embeddedChunks: 2 } });
  await law('beta', { sourceType: 'standard_template' });
  expect(codes(await listStudioLaws(query({ q: 'beta' })))).toEqual([ready.code]);
});

test('UTCID03: sources can be found by document number', async () => {
  const source = await law('gamma');
  expect(codes(await listStudioLaws(query({ q: source.documentNumber })))).toEqual([source.code]);
});

test('UTCID04: a labor template only offers the laws of its contract profile', async () => {
  const laborCode = await law('delta', { code: 'labor_code_2019' });
  await law('delta');
  expect(codes(await listStudioLaws(query({ q: 'delta', templateCode: 'labor' })))).toEqual([laborCode.code]);
});

test('UTCID05: sources can be listed by their IDs', async () => {
  const first = await law('epsilon');
  await law('epsilon');
  expect(codes(await listStudioLaws(query({ ids: [first.id] })))).toEqual([first.code]);
});

test('UTCID06: 21 sources fill a page of 20 and a second page of 1', async () => {
  for (let i = 0; i < 21; i++) await law('zeta');
  expect((await listStudioLaws(query({ q: 'zeta' }))).items).toHaveLength(20);
  expect(await listStudioLaws(query({ q: 'zeta', page: 2 }))).toMatchObject({ total: 21, pages: 2, page: 2, items: [expect.anything()] });
});

test('UTCID07: a search without matches gives one empty page', async () => {
  expect(await listStudioLaws(query({ q: 'khong-co-van-ban-nao' }))).toEqual({ items: [], total: 0, page: 1, pages: 1 });
});

test('UTCID08: a template also offers the sources linked to its contract type, not those of other types', async () => {
  await law('epsilon');
  const linked = await law('epsilon', { contractTypes: ['labor'] });
  await law('epsilon', { contractTypes: ['sales'] });
  const salesLinked = await law('zeta', { contractTypes: ['sales'] });
  await law('zeta');
  expect(codes(await listStudioLaws(query({ q: 'epsilon', templateCode: 'labor' })))).toEqual([linked.code]);
  expect(codes(await listStudioLaws(query({ q: 'zeta', templateCode: 'sales' })))).toEqual([salesLinked.code]);
});
