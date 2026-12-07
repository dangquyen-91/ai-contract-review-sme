// Unit test cases for PBK-14 renderPlaybookCatalog (UTCID01–UTCID05 in the test-case sheet).
const h = require('./helpers/playbooks');
const { renderPlaybookCatalog } = require('../dist/services/playbook/playbookCatalog.service');

let manager;
beforeAll(async () => {
  await h.start();
  manager = await h.account('manager');
});
afterAll(h.stop);
beforeEach(h.reset);
const releaseId = async (version = '1.3.0') => String((await h.PlaybookReleaseModel.findOne({ version }).select('_id').lean())._id);

test('UTCID01: the catalog of a release is a Markdown document naming its version and its playbooks', async () => {
  const { version, markdown } = await renderPlaybookCatalog(await releaseId());
  expect(version).toBe('1.3.0');
  expect(markdown).toContain('1.3.0');
  expect(markdown).toContain('Tiền lương');
  expect(markdown).toContain(h.seedClause('wages').checks[0].code);
});

test('UTCID02: the API serves it as Markdown to read inline, uncached, named after the version', async () => {
  const response = await h.call('get', `/playbook/releases/${await releaseId()}/catalog`, manager);
  expect(response.status).toBe(200);
  expect(response.headers['content-type']).toContain('text/markdown');
  expect(response.headers['content-disposition']).toBe('inline; filename="playbook-catalog-1.3.0.md"');
  expect(response.headers['cache-control']).toBe('no-store');
});

test('UTCID03: a renamed check appears under its new title in the next release only', async () => {
  const title = 'Mức lương được ghi bằng con số cụ thể';
  await h.editWages(manager, (draft) => ({ ...draft, checks: draft.checks.map((check, i) => (i ? check : { ...check, title })) }));
  await h.publish(manager);
  expect((await renderPlaybookCatalog(await releaseId('1.4.0'))).markdown).toContain(title);
  expect((await renderPlaybookCatalog(await releaseId('1.3.0'))).markdown).not.toContain(title);
});

test('UTCID04: the catalog still renders when cited articles are missing from the knowledge base', async () => {
  h.setArticleStatus('article_not_found');
  expect((await renderPlaybookCatalog(await releaseId())).markdown.length).toBeGreaterThan(0);
});

test('UTCID05: an unknown release is not found and only a Manager can export', async () => {
  await h.expectError(renderPlaybookCatalog(h.missingId()), 'Không tìm thấy phiên bản bộ tiêu chí.', 404);
  expect((await h.call('get', `/playbook/releases/${await releaseId()}/catalog`, await h.account('owner'))).status).toBe(403);
});
