// Unit test cases for PBK-12 getPlaybookReleaseDetail (UTCID01–UTCID05 in the test-case sheet).
const h = require('./helpers/playbooks');
const { getPlaybookReleaseDetail } = require('../dist/services/playbook/playbookPublish.service');

let manager;
beforeAll(async () => {
  await h.start();
  manager = await h.account('manager');
});
afterAll(h.stop);
beforeEach(h.reset);
const releaseId = async (version) => String((await h.PlaybookReleaseModel.findOne({ version }).select('_id').lean())._id);

test('UTCID01: a later release shows what changed since the release before it', async () => {
  await h.editWages(manager, (draft) => ({ ...draft, checks: draft.checks.map((check, i) => (i ? check : { ...check, title: 'Tiêu đề mới' })) }));
  await h.publish(manager);
  const detail = await getPlaybookReleaseDetail(await releaseId('1.4.0'));
  expect(detail).toMatchObject({ version: '1.4.0', status: 'active', previousVersion: '1.3.0' });
  expect(detail.changes.checks.changed).toEqual([{ code: h.seedClause('wages').checks[0].code, title: 'Tiêu đề mới', parts: ['title'] }]);
  expect(detail.changes.empty).toBe(false);
});

test('UTCID02: the first release has no previous one and lists everything as added', async () => {
  const detail = await getPlaybookReleaseDetail(await releaseId('1.3.0'));
  expect(detail.previousVersion).toBeNull();
  expect(detail.changes.playbooks.added).toHaveLength(h.seed.bundle.clausePlaybooks.length + h.seed.bundle.contractPlaybooks.length);
  expect(detail.changes.facts.added).toHaveLength(h.seed.bundle.facts.length);
});

test('UTCID03: a superseded release can still be opened', async () => {
  await h.editWages(manager, (draft) => ({ ...draft, title: 'Tên khác' }));
  await h.publish(manager);
  expect((await getPlaybookReleaseDetail(await releaseId('1.3.0'))).status).toBe('superseded');
});

test('UTCID04: an unknown release is not found and a malformed id is rejected by the API', async () => {
  await h.expectError(getPlaybookReleaseDetail(h.missingId()), 'Không tìm thấy phiên bản bộ tiêu chí.', 404);
  expect((await h.call('get', '/playbook/releases/123', manager)).status).toBe(400);
});

test('UTCID05: only a Manager opens a release', async () => {
  const id = await releaseId('1.3.0');
  expect((await h.call('get', `/playbook/releases/${id}`, manager)).status).toBe(200);
  expect((await h.call('get', `/playbook/releases/${id}`, await h.account('expert'))).status).toBe(403);
});
