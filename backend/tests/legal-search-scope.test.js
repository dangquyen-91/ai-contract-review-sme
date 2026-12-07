// Unit test cases for LEGAL-01 resolveLegalSearchScope (UTCID01–UTCID06 in the test-case sheet).
const { start, stop, LegalSourceModel } = require('./helpers/legal');
const { resolveLegalSearchScope } = require('../dist/services/legal/legalRetrieval.service');

beforeAll(start);
afterAll(stop);
beforeEach(() => LegalSourceModel.deleteMany({}));
const DAY = 24 * 60 * 60 * 1000;
const law = (code, fields = {}) => LegalSourceModel.create({ code, title: `Văn bản ${code}`, sourceType: 'law', citationLabel: code, ...fields });
const ids = (result) => result.ids.map(String).sort();

test('UTCID01: with no legal source at all there is nothing to search', async () => {
  expect(await resolveLegalSearchScope(['labor_code_2019'])).toEqual({ ids: [], scope: 'none', missingSources: ['labor_code_2019'] });
});

test('UTCID02: when every law of the contract type is in force only those laws are searched', async () => {
  const labor = await law('labor_code_2019');
  const decree = await law('decree_145_2020');
  await law('civil_code_2015');
  const result = await resolveLegalSearchScope(['labor_code_2019', 'decree_145_2020']);
  expect(result).toMatchObject({ scope: 'profile', missingSources: [] });
  expect(ids(result)).toEqual([labor.id, decree.id].sort());
});

test('UTCID03: when some laws are missing the others are searched and the missing ones are named', async () => {
  const labor = await law('labor_code_2019');
  const result = await resolveLegalSearchScope(['labor_code_2019', 'decree_145_2020']);
  expect(result).toMatchObject({ scope: 'partial', missingSources: ['decree_145_2020'] });
  expect(ids(result)).toEqual([labor.id]);
});

test('UTCID04: when none of the laws is in force every law in force is searched', async () => {
  await law('labor_code_2019', { status: 'repealed' });
  const civil = await law('civil_code_2015');
  const result = await resolveLegalSearchScope(['labor_code_2019']);
  expect(result).toMatchObject({ scope: 'all_sources', missingSources: ['labor_code_2019'] });
  expect(ids(result)).toEqual([civil.id]);
});

test('UTCID05: without contract-type laws every law in force is searched', async () => {
  const civil = await law('civil_code_2015');
  const result = await resolveLegalSearchScope();
  expect(result).toMatchObject({ scope: 'all_sources', missingSources: [] });
  expect(ids(result)).toEqual([civil.id]);
});

test('UTCID06: laws not yet effective or already expired are not in force', async () => {
  await law('labor_code_2019', { effectiveDate: new Date(Date.now() + 30 * DAY) });
  await law('decree_145_2020', { expiryDate: new Date(Date.now() - DAY) });
  const amended = await law('civil_code_2015', { status: 'amended' });
  const result = await resolveLegalSearchScope(['labor_code_2019', 'decree_145_2020']);
  expect(result.scope).toBe('all_sources');
  expect(ids(result)).toEqual([amended.id]);
});
