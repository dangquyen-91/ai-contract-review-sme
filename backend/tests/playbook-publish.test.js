// Unit test cases for PBK-10 publishPlaybook (UTCID01–UTCID09 in the test-case sheet).
const h = require('./helpers/playbooks');
const { publishPlaybook, checkPlaybookCandidate } = require('../dist/services/playbook/playbookPublish.service');

let manager;
beforeAll(async () => {
  await h.start();
  manager = await h.account('manager');
});
afterAll(h.stop);
beforeEach(h.reset);
const retitleWages = () => h.editWages(manager, (draft) => ({ ...draft, title: 'Tiền lương và phụ cấp' }));
const inputOf = async () => {
  const { baseReleaseId, unitRevisions } = await checkPlaybookCandidate();
  return { baseReleaseId, unitRevisions };
};

test('UTCID01: a Manager publishes the drafts as release 1.4.0, which becomes active; the publish is audited', async () => {
  await retitleWages();
  const response = await h.publish(manager, 'Đổi tên nhóm tiền lương');
  expect(response.status).toBe(201);
  expect(response.body.data.release).toMatchObject({ version: '1.4.0', status: 'active', notes: 'Đổi tên nhóm tiền lương', publishedBy: manager.id });
  expect(response.headers.location).toBe(`/api/v1/playbook/releases/${response.body.data.release.id}`);
  expect((await h.getActivePlaybook()).version).toBe('1.4.0');
  expect(await h.PlaybookReleaseModel.findOne({ version: '1.3.0' }).lean()).toMatchObject({ status: 'superseded' });
  expect(await h.AuditEventModel.findOne({ action: 'playbook.publish' }).lean()).toMatchObject({ target: { type: 'playbook_release', label: '1.4.0' } });
});

test('UTCID02: after publishing, the units hold the published content and nothing is pending', async () => {
  await retitleWages();
  await h.publish(manager);
  const wages = await h.unitOf('clause', 'wages');
  expect(wages.publishedJson).toBe(wages.draftJson);
  expect(wages.hasUnpublishedChanges).toBe(false);
  expect((await checkPlaybookCandidate()).nothingToPublish).toBe(true);
});

test('UTCID03: a second publish becomes 1.5.0', async () => {
  await retitleWages();
  await h.publish(manager);
  await h.editWages(manager, (draft) => ({ ...draft, title: 'Tiền lương' }));
  expect((await h.publish(manager)).body.data.release.version).toBe('1.5.0');
});

test('UTCID04: nothing to publish is rejected', async () => {
  await h.expectError(publishPlaybook(manager.id, await inputOf()), 'Bộ tiêu chí không có thay đổi nào so với phiên bản đang áp dụng.', 409, 'PLAYBOOK_NOTHING_TO_PUBLISH');
});

test('UTCID05: a draft changed after the check is rejected instead of publishing something else', async () => {
  await retitleWages();
  const input = await inputOf();
  await h.editWages(manager, (draft) => ({ ...draft, title: 'Đổi lần nữa' }));
  await h.expectError(publishPlaybook(manager.id, input), 'Bộ tiêu chí vừa thay đổi sau lần kiểm tra. Vui lòng kiểm tra lại trước khi áp dụng.', 409, 'PLAYBOOK_CANDIDATE_CHANGED');
});

test('UTCID06: drafts citing articles missing from the knowledge base cannot be published', async () => {
  await retitleWages();
  h.setArticleStatus('article_not_found');
  const failure = await h.expectError(publishPlaybook(manager.id, await inputOf()), 'Bộ tiêu chí còn lỗi nên chưa thể áp dụng.', 400, 'PLAYBOOK_INVALID');
  expect(failure.meta.unverifiedRefs.length).toBeGreaterThan(0);
});

test('UTCID07: a changed AI extraction prompt needs a completed test run first', async () => {
  await h.editWages(manager, (draft) => ({ ...draft, fields: draft.fields.map((field, i) => (i ? field : { ...field, extraction: `${field.extraction} Be precise.` })) }));
  await h.expectError(publishPlaybook(manager.id, await inputOf()),
    'Bản nháp có sửa câu lệnh trích xuất cho AI. Vui lòng chạy thử bản nháp trên một hợp đồng mẫu trước khi áp dụng.', 409, 'PLAYBOOK_TEST_RUN_REQUIRED');
});

test('UTCID08: once a test run of the same prompts has completed, the prompt change can be published', async () => {
  await h.editWages(manager, (draft) => ({ ...draft, fields: draft.fields.map((field, i) => (i ? field : { ...field, extraction: `${field.extraction} Be precise.` })) }));
  const { testRun } = await checkPlaybookCandidate();
  const active = await h.getActivePlaybook();
  await h.PlaybookTestRunModel.create({
    createdBy: manager._id, fileName: 'mau.pdf', mimeType: 'application/pdf', contractType: 'labor', baseReleaseId: active.releaseId,
    baseVersion: active.version, candidateFingerprint: 'x', promptFingerprint: testRun.promptFingerprint, candidateJson: '{}',
    status: 'completed', finishedAt: new Date(), expiresAt: new Date(Date.now() + 86_400_000),
  });
  expect((await publishPlaybook(manager.id, await inputOf())).release.version).toBe('1.4.0');
});

test('UTCID09: an empty unit list is rejected by the API and only a Manager can publish', async () => {
  const { baseReleaseId } = await inputOf();
  expect((await h.call('post', '/playbook/publish', manager, { baseReleaseId, unitRevisions: [] })).status).toBe(400);
  await retitleWages();
  expect((await h.call('post', '/playbook/publish', await h.account('administrator'), await inputOf())).status).toBe(403);
});
