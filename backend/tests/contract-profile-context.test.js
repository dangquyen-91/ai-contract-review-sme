// Unit test cases for PROF-03 validateContractContext (UTCID01–UTCID07 in the test-case sheet).
const { start, stop, expectError } = require('./helpers/segmented');
const { resolveContractProfile, validateContractContext } = require('../dist/services/contract/contractProfile.service');

beforeAll(start);
afterAll(stop);
const PARTY = 'Bên của bạn phải là một trong: employee, employer';
const INDUSTRY = 'Ngành kinh doanh không hợp lệ. Vui lòng chọn lại.';
const validate = async (context, code = 'labor') => validateContractContext(await resolveContractProfile(code), context);

test('UTCID01: a party of the contract type and a known industry are accepted', async () => {
  await expect(validate({ ourParty: 'employer', industry: 'retail' })).resolves.toBeUndefined();
});

test('UTCID02: a context without party and industry is accepted', async () => {
  await expect(validate({})).resolves.toBeUndefined();
});

test('UTCID03: empty party and industry count as not given', async () => {
  await expect(validate({ ourParty: '', industry: '' })).resolves.toBeUndefined();
});

test('UTCID04: a party that does not exist is rejected with the allowed parties', async () => {
  await expectError(validate({ ourParty: 'manager' }), PARTY, 400);
});

test('UTCID05: a party of another contract type is rejected', async () => {
  await expectError(validate({ ourParty: 'buyer' }), PARTY, 400);
  await expectError(validate({ ourParty: 'employee' }, 'service'), 'Bên của bạn phải là một trong: client, provider', 400);
});

test('UTCID06: an unknown industry is rejected', async () => {
  await expectError(validate({ ourParty: 'employee', industry: 'mining' }), INDUSTRY, 400);
});

test('UTCID07: the party is checked before the industry', async () => {
  await expectError(validate({ ourParty: 'manager', industry: 'mining' }), PARTY, 400);
});

test('review context names the organization industry, whether a catalog code or typed by hand', async () => {
  const { buildReviewContext } = require('../dist/services/contract/contractProfile.service');
  const { OrganizationModel } = require('../dist/models/organization.model');
  const catalog = await OrganizationModel.create({ name: 'Catalog industry', industry: 'retail' });
  const typed = await OrganizationModel.create({ name: 'Typed industry', industry: 'Logistics và kho vận' });
  expect((await buildReviewContext({ type: 'labor', orgId: catalog._id })).industryName).toBe('Bán lẻ');
  expect((await buildReviewContext({ type: 'labor', orgId: typed._id })).industryName).toBe('Logistics và kho vận');
  // A contract's own industry is a validated catalog code and wins over the organization's.
  expect((await buildReviewContext({ type: 'labor', orgId: typed._id, industry: 'fnb' })).industryName).toBe('Ăn uống (F&B)');
});
