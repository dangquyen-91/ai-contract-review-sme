// Unit test cases for PBK-16 listTestRuns (UTCID01–UTCID05 in the test-case sheet).
const h = require('./helpers/playbooks');
const { listTestRuns } = require('../dist/services/playbook/playbookTestRun.service');

const MINUTE = 60_000;
let manager;
beforeAll(async () => {
  await h.start();
  manager = await h.account('manager');
});
afterAll(h.stop);
beforeEach(h.reset);
/** Stores `count` test runs of the Manager, the first one the oldest. */
async function runs(count, fields = {}) {
  const active = await h.getActivePlaybook();
  const now = Date.now();
  return h.PlaybookTestRunModel.insertMany(Array.from({ length: count }, (_, i) => ({
    createdBy: manager._id, fileName: `mau-${i + 1}.pdf`, mimeType: 'application/pdf', contractType: 'labor',
    baseReleaseId: active.releaseId, baseVersion: active.version, candidateFingerprint: 'x', promptFingerprint: 'y', candidateJson: '{}',
    expiresAt: new Date(now + 86_400_000), createdAt: new Date(now - (count - i) * MINUTE), ...fields,
  })));
}

test('UTCID01: test runs are listed newest first with their status and base release', async () => {
  await runs(3);
  const list = await listTestRuns();
  expect(list.map((run) => run.fileName)).toEqual(['mau-3.pdf', 'mau-2.pdf', 'mau-1.pdf']);
  expect(list[0]).toMatchObject({ status: 'queued', contractType: 'labor', baseVersion: '1.3.0', createdBy: manager.id, summary: null });
});

test('UTCID02: a finished run shows its times and summary', async () => {
  await runs(1, { status: 'completed', startedAt: new Date(), finishedAt: new Date(), summary: { results: 12, failed: 2 } });
  expect((await listTestRuns())[0]).toMatchObject({ status: 'completed', summary: { results: 12, failed: 2 } });
});

test('UTCID03: at most the 50 newest runs are listed', async () => {
  await runs(52);
  const list = await listTestRuns();
  expect(list).toHaveLength(50);
  expect(list[0].fileName).toBe('mau-52.pdf');
});

test('UTCID04: with no run the list is empty', async () => {
  expect(await listTestRuns()).toEqual([]);
});

test('UTCID05: only a Manager lists the test runs', async () => {
  expect((await h.call('get', '/playbook/test-runs', manager)).status).toBe(200);
  expect((await h.call('get', '/playbook/test-runs', await h.account('expert'))).status).toBe(403);
});
