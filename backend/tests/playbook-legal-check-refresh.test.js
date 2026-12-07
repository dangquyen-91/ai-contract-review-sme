// Unit test cases for PBK-19 refreshPlaybookLegalCheck (UTCID01–UTCID05 in the test-case sheet).
const h = require('./helpers/playbooks');
const { refreshPlaybookLegalCheck } = require('../dist/services/playbook/playbookLegalCheck.service');

let manager;
beforeAll(async () => {
  await h.start();
  manager = await h.account('manager');
});
afterAll(h.stop);
beforeEach(h.reset);

test('UTCID01: a Manager re-checks the active release against the knowledge base; the result is stamped manual', async () => {
  const response = await h.call('post', '/playbook/legal-check', manager);
  expect(response.status).toBe(200);
  expect(response.body.data).toMatchObject({ version: '1.3.0', trigger: 'manual', checks: [] });
});

test('UTCID02: articles that disappeared from the knowledge base show up after the re-check', async () => {
  h.setArticleStatus('article_not_found');
  const check = await refreshPlaybookLegalCheck();
  expect(check.verifiedLegalRefs).toBe(0);
  expect(check.checks.length + check.requiredContent.length).toBeGreaterThan(0);
});

test('UTCID03: articles added back to the knowledge base clear the list again', async () => {
  h.setArticleStatus('article_not_found');
  await refreshPlaybookLegalCheck();
  h.setArticleStatus('verified');
  const check = await refreshPlaybookLegalCheck();
  expect(check).toMatchObject({ checks: [], requiredContent: [] });
  expect(check.legalRefs).toBe(check.verifiedLegalRefs);
});

test('UTCID04: the stored verification of the active release is updated, not that of older releases', async () => {
  await h.editWages(manager, (draft) => ({ ...draft, title: 'Tên mới' }));
  await h.publish(manager);
  await refreshPlaybookLegalCheck();
  const releases = await h.PlaybookReleaseModel.find().select('version verification.trigger').lean();
  expect(Object.fromEntries(releases.map((release) => [release.version, release.verification.trigger]))).toEqual({ '1.3.0': 'seed', '1.4.0': 'manual' });
});

test('UTCID05: only a Manager can re-check', async () => {
  expect((await h.call('post', '/playbook/legal-check', await h.account('administrator'))).status).toBe(403);
});
