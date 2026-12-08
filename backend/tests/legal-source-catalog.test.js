// Unit test cases for LEG-13 listLegalSourceCatalog (UTCID01–UTCID03 in the test-case sheet).
const { start, stop, manager, created, listLegalSourceCatalog } = require('./helpers/legal');
const { LEGAL_SOURCE_CATALOG } = require('../dist/services/legal/legalSourceCatalog.data');

beforeAll(start);
afterAll(stop);
const entry = (catalog, code) => catalog.find((item) => item.code === code);

test('UTCID01: every catalog law is listed with its label, the contract types and the checks citing it', async () => {
  const catalog = await listLegalSourceCatalog();
  expect(catalog.map((item) => item.code)).toEqual(Object.keys(LEGAL_SOURCE_CATALOG));
  expect(entry(catalog, 'labor_code_2019')).toMatchObject({
    label: LEGAL_SOURCE_CATALOG.labor_code_2019, usedByProfiles: [{ code: 'labor', name: 'Hợp đồng lao động' }], legalSource: null,
  });
  expect(entry(catalog, 'labor_code_2019').checkCodes).toEqual(expect.arrayContaining(['TH-04', 'CD-05']));
});

test('UTCID02: a catalog law stored in the library shows its title and states', async () => {
  const { actor } = await manager();
  const source = await created(actor, { input: { code: 'civil_code_2015', title: 'Bộ luật Dân sự 2015', documentNumber: undefined } });
  expect(entry(await listLegalSourceCatalog(), 'civil_code_2015').legalSource).toEqual({
    _id: String(source._id), title: 'Bộ luật Dân sự 2015', status: 'in_force', ingestionStatus: 'queued',
  });
});

test('UTCID03: a law outside the catalog is not listed', async () => {
  const { actor } = await manager();
  const custom = await created(actor);
  expect(entry(await listLegalSourceCatalog(), custom.code)).toBeUndefined();
});
