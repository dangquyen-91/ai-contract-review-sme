// Unit test cases for PBK-18 getPlaybookLegalCheck (UTCID01–UTCID05 in the test-case sheet).
const h = require('./helpers/playbooks');
const { getPlaybookLegalCheck } = require('../dist/services/playbook/playbookLegalCheck.service');

let manager;
beforeAll(async () => {
  await h.start();
  manager = await h.account('manager');
});
afterAll(h.stop);
beforeEach(h.reset);
/** Seeds the release again while the law lookup answers `status` for every cited article. */
async function seededWith(status) {
  h.setArticleStatus(status);
  await Promise.all([h.PlaybookReleaseModel.deleteMany({}), h.PlaybookUnitModel.deleteMany({})]);
  await require('../dist/services/playbook/playbookRelease.service').seedPlaybookRelease();
}

test('UTCID01: when every cited article is verified the active release has nothing to fix', async () => {
  const check = await getPlaybookLegalCheck();
  expect(check).toMatchObject({ version: '1.3.0', trigger: 'seed', checks: [], requiredContent: [] });
  expect(check.legalRefs).toBe(check.verifiedLegalRefs);
});

test('UTCID02: unverified articles are grouped by check, with the check title and the unit to open', async () => {
  await seededWith('article_not_found');
  const check = await getPlaybookLegalCheck();
  expect(check.verifiedLegalRefs).toBe(0);
  const wagesCheck = check.checks.find((entry) => entry.unit?.title === 'Tiền lương');
  expect(wagesCheck).toMatchObject({ unit: { title: 'Tiền lương' } });
  expect(wagesCheck.refs[0]).toMatchObject({ status: 'article_not_found' });
});

test('UTCID03: unverified articles behind the required content of a contract type are grouped by contract type', async () => {
  await seededWith('article_not_found');
  const { requiredContent } = await getPlaybookLegalCheck();
  expect(requiredContent.length).toBeGreaterThan(0);
  expect(requiredContent[0]).toMatchObject({ unit: { id: expect.any(String) } });
  expect(requiredContent[0].refs.length).toBeGreaterThan(0);
});

test('UTCID04: with no release yet, the seed release is created on first use', async () => {
  await Promise.all([h.PlaybookReleaseModel.deleteMany({}), h.PlaybookUnitModel.deleteMany({})]);
  expect((await getPlaybookLegalCheck()).version).toBe('1.3.0');
});

test('UTCID05: only a Manager reads the legal check', async () => {
  expect((await h.call('get', '/playbook/legal-check', manager)).status).toBe(200);
  expect((await h.call('get', '/playbook/legal-check', await h.account('owner'))).status).toBe(403);
});
