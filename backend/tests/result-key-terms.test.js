// Unit test cases for RES-03 listKeyTerms (UTCID01–UTCID05 in the test-case sheet).
const {
  start, stop, segmentedContract, personal, addVersion, missingId, expectError, ContractVersionModel,
} = require('./helpers/segmented');
const { listKeyTerms } = require('../dist/services/analysis/keyTerms.service');

beforeAll(start);
afterAll(stop);
const EXTRACTED = new Date('2026-11-20T08:00:00Z');

async function withTerms(terms) {
  const ctx = await segmentedContract();
  await ContractVersionModel.updateOne({ _id: ctx.version._id }, { $set: { keyTerms: terms(ctx), keyTermsExtractedAt: EXTRACTED } });
  return ctx;
}

test('UTCID01: key terms are returned with their value, clause and quote', async () => {
  const ctx = await withTerms((c) => [
    { key: 'wages.wage_amount', label: 'Mức lương', textValue: '15.000.000 đồng mỗi tháng', clauseId: c.clauses[2]._id, quote: 'Mức lương 15.000.000 đồng mỗi tháng' },
    { key: 'wages.wage_deduction_percent', label: 'Mức khấu trừ', numberValue: 10 },
    { key: 'wages.wage_in_foreign_currency', label: 'Trả bằng ngoại tệ', booleanValue: false },
  ]);
  const { extractedAt, terms } = await listKeyTerms(ctx.space.id, ctx.contract.id);
  expect(extractedAt).toEqual(EXTRACTED);
  expect(terms).toEqual([
    { key: 'wages.wage_amount', label: 'Mức lương', value: '15.000.000 đồng mỗi tháng', deferred: false, clause: { index: 2, title: 'Điều 2' }, quote: 'Mức lương 15.000.000 đồng mỗi tháng' },
    { key: 'wages.wage_deduction_percent', label: 'Mức khấu trừ', value: 10, deferred: false, clause: null, quote: null },
    { key: 'wages.wage_in_foreign_currency', label: 'Trả bằng ngoại tệ', value: false, deferred: false, clause: null, quote: null },
  ]);
});

test('UTCID02: a term fixed in another document is marked deferred', async () => {
  const ctx = await withTerms(() => [{ key: 'contract.price', label: 'Giá', textValue: 'theo Phụ lục 01', deferred: true }]);
  const { terms } = await listKeyTerms(ctx.space.id, ctx.contract.id);
  expect(terms[0]).toMatchObject({ value: 'theo Phụ lục 01', deferred: true });
});

test('UTCID03: a version whose terms were not extracted yet gives an empty list', async () => {
  const ctx = await segmentedContract();
  expect(await listKeyTerms(ctx.space.id, ctx.contract.id)).toEqual({ extractedAt: null, terms: [] });
});

test('UTCID04: the terms of a chosen earlier version are returned', async () => {
  const ctx = await withTerms(() => [{ key: 'wages.wage_amount', label: 'Mức lương', textValue: '15.000.000 đồng' }]);
  await addVersion(ctx.contract);
  expect((await listKeyTerms(ctx.space.id, ctx.contract.id)).terms).toEqual([]);
  expect((await listKeyTerms(ctx.space.id, ctx.contract.id, String(ctx.version._id))).terms).toHaveLength(1);
});

test('UTCID05: another account or an unknown version is not found', async () => {
  const ctx = await segmentedContract();
  const stranger = await personal();
  await expectError(listKeyTerms(stranger.id, ctx.contract.id), 'Không tìm thấy hợp đồng.', 404);
  await expectError(listKeyTerms(ctx.space.id, ctx.contract.id, missingId()), 'Không tìm thấy phiên bản hợp đồng.', 404);
});
