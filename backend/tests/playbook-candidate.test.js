// Unit test cases for PBK-09 checkPlaybookCandidate (UTCID01–UTCID07 in the test-case sheet).
const h = require('./helpers/playbooks');
const { checkPlaybookCandidate } = require('../dist/services/playbook/playbookPublish.service');

let manager;
beforeAll(async () => {
  await h.start();
  manager = await h.account('manager');
});
afterAll(h.stop);
beforeEach(h.reset);

test('UTCID01: with no draft change the candidate is valid but has nothing to publish', async () => {
  const check = await checkPlaybookCandidate();
  expect(check).toMatchObject({ valid: true, nothingToPublish: true, problems: [], unverifiedRefs: [], baseVersion: '1.3.0', pendingUnits: [] });
  expect(check.unitRevisions).toHaveLength(1 + h.seed.bundle.contractPlaybooks.length + h.seed.bundle.clausePlaybooks.length);
  expect(check.testRun).toMatchObject({ required: false, satisfied: true });
});

test('UTCID02: a changed check is listed with the parts that changed and its unit is pending', async () => {
  await h.editWages(manager, (draft) => ({ ...draft, checks: draft.checks.map((check, i) => (i ? check : { ...check, title: 'Tiêu đề mới' })) }));
  const check = await checkPlaybookCandidate();
  expect(check.nothingToPublish).toBe(false);
  expect(check.changes.checks.changed).toEqual([{ code: h.seedClause('wages').checks[0].code, title: 'Tiêu đề mới', parts: ['title'] }]);
  expect(check.pendingUnits.map((unit) => unit.title)).toEqual(['Tiền lương']);
});

test('UTCID03: a new playbook and a retired one are listed as added and removed', async () => {
  await h.call('post', '/playbook/units', manager, { kind: 'clause', definition: h.newClausePlaybook() });
  const wages = await h.unitOf('clause', 'wages');
  await h.call('post', `/playbook/units/${wages.id}/retire`, manager, { revision: wages.revision });
  const { changes } = await checkPlaybookCandidate();
  expect(changes.playbooks.added).toEqual([{ key: 'clause:data_protection', title: 'Bảo vệ dữ liệu cá nhân' }]);
  expect(changes.playbooks.removed).toEqual([{ key: 'clause:wages', title: 'Tiền lương' }]);
});

test('UTCID04: cited law articles missing from the knowledge base make the candidate invalid', async () => {
  h.setArticleStatus('article_not_found');
  const check = await checkPlaybookCandidate();
  expect(check.valid).toBe(false);
  expect(check.unverifiedRefs.length).toBeGreaterThan(0);
  expect(check.unverifiedRefs[0]).toMatchObject({ status: 'article_not_found' });
});

test('UTCID05: a changed AI extraction prompt requires a test run before publishing', async () => {
  await h.editWages(manager, (draft) => ({ ...draft, fields: draft.fields.map((field, i) => (i ? field : { ...field, extraction: `${field.extraction} Be precise.` })) }));
  const { testRun } = await checkPlaybookCandidate();
  expect(testRun).toMatchObject({ required: true, satisfied: false, testRunId: null, promptChanges: { facts: [], fields: ['clause:wages.wage_amount'] } });
});

test('UTCID06: a check that a contract type cannot use is reported as a problem', async () => {
  await h.editWages(manager, (draft) => ({
    ...draft, checks: draft.checks.map((check, i) => (i ? check : { ...check, appliesTo: { ...(check.appliesTo ?? {}), contractTypes: ['loan'] } })),
  }));
  const check = await checkPlaybookCandidate();
  expect(check.valid).toBe(false);
  expect(check.problems.join(' ')).toContain('loan');
});

test('UTCID07: the check is read uncached by a Manager only', async () => {
  const response = await h.call('get', '/playbook/candidate', manager);
  expect(response.status).toBe(200);
  expect(response.headers['cache-control']).toBe('no-store');
  expect((await h.call('get', '/playbook/candidate', await h.account('administrator'))).status).toBe(403);
});
