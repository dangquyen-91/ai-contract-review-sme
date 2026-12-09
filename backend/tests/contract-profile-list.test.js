// Unit test cases for PROF-01 listContractProfiles (UTCID01–UTCID09 in the test-case sheet).
const { start, stop } = require('./helpers/segmented');
const { LegalSourceModel } = require('../dist/models/legalSource.model');
const { ContractProfileModel } = require('../dist/models/contractProfile.model');
const { listContractProfiles } = require('../dist/services/contract/contractProfile.service');

beforeAll(start);
afterAll(stop);
const DAY = 24 * 60 * 60 * 1000;
const profileOf = async (code) => (await listContractProfiles()).find((profile) => profile.code === code);
const sourceOf = async (profile, code) => (await profileOf(profile)).legalSources.find((source) => source.code === code);
const addSource = (code, fields = {}) =>
  LegalSourceModel.create({ code, title: `Văn bản ${code}`, sourceType: 'law', citationLabel: code, ...fields });

test('UTCID01: every supported contract type is listed by segment, then code', async () => {
  const profiles = await listContractProfiles();
  expect(profiles.map((profile) => [profile.segment, profile.code])).toEqual([
    ['both', 'labor'], ['business', 'office_lease'], ['business', 'sales'], ['business', 'service'],
    ['individual', 'housing_purchase'], ['individual', 'life_insurance'],
  ]);
});

test('UTCID02: each contract type lists its parties, aliases, redaction policy and the industries', async () => {
  const labor = await profileOf('labor');
  expect(labor).toMatchObject({
    name: 'Hợp đồng lao động',
    parties: [{ code: 'employee', name: 'Người lao động' }, { code: 'employer', name: 'Người sử dụng lao động' }],
    aliases: [],
  });
  expect(labor.redactionPolicy).toEqual(expect.arrayContaining(['person_name', 'national_id', 'phone', 'tax_code']));
  expect(labor.industries.map((industry) => industry.code)).toEqual(['fnb', 'it_services', 'retail']);
  expect((await profileOf('service')).aliases).toEqual(['saas']);
});

test('UTCID03: the clauses a contract must contain come from the playbook, named from the taxonomy', async () => {
  const labor = await profileOf('labor');
  expect(labor.expectedClauses).toHaveLength(5);
  expect(labor.expectedClauses[2]).toEqual({ code: 'wages', name: 'Tiền lương và phúc lợi', checkCode: 'LD-03', basis: 'law' });
});

test('UTCID04: a legal source missing from the knowledge base is named from the catalog and not searchable', async () => {
  expect(await sourceOf('labor', 'decree_145_2020')).toEqual({
    code: 'decree_145_2020', name: 'Nghị định 145/2020/NĐ-CP', linked: false, inKnowledgeBase: false, inForce: false, searchable: false,
  });
});

test('UTCID05: an ingested legal source in force is searchable and shows its stored title', async () => {
  await addSource('labor_code_2019', { title: 'Bộ luật Lao động số 45/2019/QH14', ingestion: { status: 'completed', totalChunks: 300, embeddedChunks: 300 } });
  expect(await sourceOf('labor', 'labor_code_2019')).toEqual({
    code: 'labor_code_2019', name: 'Bộ luật Lao động số 45/2019/QH14', linked: false, inKnowledgeBase: true, inForce: true, searchable: true, ingestionStatus: 'completed',
  });
});

test('UTCID06: a legal source with no embedded chunk yet is in the knowledge base but not searchable', async () => {
  await addSource('civil_code_2015', { ingestion: { status: 'running', totalChunks: 500, embeddedChunks: 0 } });
  expect(await sourceOf('service', 'civil_code_2015')).toMatchObject({ inKnowledgeBase: true, inForce: true, searchable: false, ingestionStatus: 'running' });
});

test('UTCID07: a repealed or not yet effective legal source is not searchable', async () => {
  const ingested = { ingestion: { status: 'completed', totalChunks: 10, embeddedChunks: 10 } };
  await addSource('commercial_law_2005', { status: 'repealed', ...ingested });
  await addSource('housing_law_2023', { effectiveDate: new Date(Date.now() + 30 * DAY), ...ingested });
  expect(await sourceOf('sales', 'commercial_law_2005')).toMatchObject({ inKnowledgeBase: true, inForce: false, searchable: false });
  expect(await sourceOf('housing_purchase', 'housing_law_2023')).toMatchObject({ inKnowledgeBase: true, inForce: false, searchable: false });
});

test('UTCID08: a contract type without a playbook has no expected clauses', async () => {
  await ContractProfileModel.create({
    code: 'zz_custom', name: 'Hợp đồng thử', promptLabel: 'hợp đồng thử', segment: 'business',
    parties: [{ code: 'party_a', name: 'Bên A' }], clauseCategories: ['other'], redactionPolicy: [], governingLaws: [], legalSourceCodes: [],
  });
  expect(await profileOf('zz_custom')).toMatchObject({ expectedClauses: [], legalSources: [], parties: [{ code: 'party_a', name: 'Bên A' }] });
});

test('UTCID09: a legal source linked to a contract type is listed after its catalog sources, once, marked as linked', async () => {
  const ingested = { ingestion: { status: 'completed', totalChunks: 10, embeddedChunks: 10 } };
  await addSource('insurance_decree_2023', { title: 'Nghị định 46/2023/NĐ-CP', contractTypes: ['life_insurance'], ...ingested });
  await addSource('labor_code_2019_linked', { contractTypes: ['labor'], ...ingested });
  const insurance = await profileOf('life_insurance');
  expect(insurance.legalSources.at(-1)).toEqual({
    code: 'insurance_decree_2023', name: 'Nghị định 46/2023/NĐ-CP', linked: true, inKnowledgeBase: true, inForce: true, searchable: true, ingestionStatus: 'completed',
  });
  expect(insurance.legalSources.filter((source) => source.code === 'insurance_decree_2023')).toHaveLength(1);
  expect((await profileOf('sales')).legalSources.some((source) => source.linked)).toBe(false);
});
