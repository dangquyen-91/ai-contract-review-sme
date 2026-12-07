// Unit test cases for PROF-02 resolveContractProfile (UTCID01–UTCID05 in the test-case sheet).
const { start, stop, expectError } = require('./helpers/segmented');
const { resolveContractProfile } = require('../dist/services/contract/contractProfile.service');

beforeAll(start);
afterAll(stop);

test('UTCID01: a contract type code gives its profile', async () => {
  const profile = await resolveContractProfile('labor');
  expect(profile).toMatchObject({ code: 'labor', name: 'Hợp đồng lao động', legalSourceCodes: ['labor_code_2019', 'decree_145_2020'] });
  expect(profile.parties.map((party) => party.code)).toEqual(['employee', 'employer']);
});

test('UTCID02: an alias gives the profile it belongs to', async () => {
  expect(await resolveContractProfile('saas')).toMatchObject({ code: 'service', name: 'Cung ứng dịch vụ' });
});

test('UTCID03: an unknown contract type is rejected', async () => {
  await expectError(resolveContractProfile('loan'), 'Loại hợp đồng không hợp lệ: loan', 400);
});

test('UTCID04: an empty contract type is rejected', async () => {
  await expectError(resolveContractProfile(''), 'Loại hợp đồng không hợp lệ: ', 400);
});

test('UTCID05: codes are matched exactly, so an upper-case code is rejected', async () => {
  await expectError(resolveContractProfile('LABOR'), 'Loại hợp đồng không hợp lệ: LABOR', 400);
});
