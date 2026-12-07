// Unit test cases for PBK-17 getTestRun (UTCID01–UTCID06 in the test-case sheet).
const h = require('./helpers/playbooks');
const { getTestRun, promptFingerprintOf, candidateFingerprintOf } = require('../dist/services/playbook/playbookTestRun.service');
const { loadCandidate } = require('../dist/services/playbook/playbookCandidate.service');

let manager;
beforeAll(async () => {
  await h.start();
  manager = await h.account('manager');
});
afterAll(h.stop);
beforeEach(h.reset);
/** A test run of the current drafts; `fields` changes it. */
async function runOfDrafts(fields = {}) {
  const [active, { bundle }] = await Promise.all([h.getActivePlaybook(), loadCandidate()]);
  return h.PlaybookTestRunModel.create({
    createdBy: manager._id, fileName: 'mau.pdf', mimeType: 'application/pdf', contractType: 'labor', baseReleaseId: active.releaseId,
    baseVersion: active.version, candidateFingerprint: candidateFingerprintOf(bundle), promptFingerprint: promptFingerprintOf(bundle),
    candidateJson: JSON.stringify(bundle), expiresAt: new Date(Date.now() + 86_400_000), ...fields,
  });
}

test('UTCID01: a completed run is returned with its result and still matches the current drafts', async () => {
  const run = await runOfDrafts({ status: 'completed', extractedText: 'HỢP ĐỒNG', resultJson: JSON.stringify({ results: [{ code: 'TL-01', outcome: 'passed' }] }) });
  const view = await getTestRun(run.id);
  expect(view).toMatchObject({
    id: run.id, status: 'completed', matchesCurrentDraft: true, matchesCurrentPrompts: true, baseIsActive: true, canReuseText: true,
    result: { results: [{ code: 'TL-01', outcome: 'passed' }] },
  });
});

test('UTCID02: a queued run has no result and its text cannot be reused yet', async () => {
  const view = await getTestRun((await runOfDrafts()).id);
  expect(view).toMatchObject({ status: 'queued', result: null, canReuseText: false });
});

test('UTCID03: after a draft change the run no longer matches the drafts; a title change keeps the prompts', async () => {
  const run = await runOfDrafts();
  await h.editWages(manager, (draft) => ({ ...draft, title: 'Tên mới' }));
  expect(await getTestRun(run.id)).toMatchObject({ matchesCurrentDraft: false, matchesCurrentPrompts: true });
});

test('UTCID04: after a new release the run was based on an older release', async () => {
  const run = await runOfDrafts();
  await h.editWages(manager, (draft) => ({ ...draft, title: 'Tên mới' }));
  await h.publish(manager);
  expect((await getTestRun(run.id)).baseIsActive).toBe(false);
});

test('UTCID05: an unknown run is not found and a malformed id is rejected by the API', async () => {
  await h.expectError(getTestRun(h.missingId()), 'Không tìm thấy lần chạy thử.', 404);
  expect((await h.call('get', '/playbook/test-runs/xyz', manager)).status).toBe(400);
});

test('UTCID06: a Manager reads it uncached; other roles cannot', async () => {
  const run = await runOfDrafts();
  const response = await h.call('get', `/playbook/test-runs/${run.id}`, manager);
  expect(response.status).toBe(200);
  expect(response.headers['cache-control']).toBe('no-store');
  expect((await h.call('get', `/playbook/test-runs/${run.id}`, await h.account('administrator'))).status).toBe(403);
});
