// Unit test cases for PBK-13 activatePlaybookRelease (UTCID01–UTCID06 in the test-case sheet).
const h = require('./helpers/playbooks');
const { activatePlaybookRelease } = require('../dist/services/playbook/playbookPublish.service');

let manager;
beforeAll(async () => {
  await h.start();
  manager = await h.account('manager');
});
afterAll(h.stop);
beforeEach(h.reset);
const releaseId = async (version) => String((await h.PlaybookReleaseModel.findOne({ version }).select('_id').lean())._id);
/** Publishes 1.4.0 with the wages playbook renamed, leaving 1.3.0 superseded. */
async function secondRelease() {
  await h.editWages(manager, (draft) => ({ ...draft, title: 'Tiền lương mới' }));
  await h.publish(manager);
}

test('UTCID01: a Manager rolls back to 1.3.0; it becomes active again and the action is audited', async () => {
  await secondRelease();
  const response = await h.call('post', `/playbook/releases/${await releaseId('1.3.0')}/activate`, manager);
  expect(response.status).toBe(200);
  expect(response.body.data).toMatchObject({ release: { version: '1.3.0', status: 'active' }, previousRelease: { version: '1.4.0' } });
  expect((await h.getActivePlaybook()).version).toBe('1.3.0');
  expect(await h.AuditEventModel.findOne({ action: 'playbook.activate' }).lean()).toMatchObject({ changes: { previousVersion: '1.4.0' } });
});

test('UTCID02: after the rollback the units hold the old published content, and the newer draft is pending again', async () => {
  await secondRelease();
  await activatePlaybookRelease(await releaseId('1.3.0'));
  const wages = await h.unitOf('clause', 'wages');
  expect(JSON.parse(wages.publishedJson).title).toBe('Tiền lương');
  expect(h.draftOf(wages).title).toBe('Tiền lương mới');
  expect(wages.hasUnpublishedChanges).toBe(true);
});

test('UTCID03: the release re-checks its cited law articles when it is activated again', async () => {
  await secondRelease();
  const id = await releaseId('1.3.0');
  await activatePlaybookRelease(id);
  expect((await h.PlaybookReleaseModel.findById(id).lean()).verification.trigger).toBe('activate');
});

test('UTCID04: the active release cannot be activated again', async () => {
  await h.expectError(activatePlaybookRelease(await releaseId('1.3.0')), 'Phiên bản này đang được áp dụng.', 409, 'PLAYBOOK_RELEASE_ACTIVE');
});

test('UTCID05: a release whose cited articles are no longer in the knowledge base cannot be activated', async () => {
  await secondRelease();
  h.setArticleStatus('article_not_found');
  await h.expectError(activatePlaybookRelease(await releaseId('1.3.0')),
    'Phiên bản này không còn hợp lệ với dữ liệu hiện tại nên không thể áp dụng lại.', 409, 'PLAYBOOK_RELEASE_INVALID');
  expect((await h.getActivePlaybook()).version).toBe('1.4.0');
});

test('UTCID06: an unknown release is not found and only a Manager can activate', async () => {
  await h.expectError(activatePlaybookRelease(h.missingId()), 'Không tìm thấy phiên bản bộ tiêu chí.', 404);
  await secondRelease();
  expect((await h.call('post', `/playbook/releases/${await releaseId('1.3.0')}/activate`, await h.account('administrator'))).status).toBe(403);
});
