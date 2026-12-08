// Unit test cases for PBK-15 createTestRun (UTCID01–UTCID10 in the test-case sheet).
jest.mock('../dist/services/playbook/playbookTestRunWorker.service', () => ({
  ...jest.requireActual('../dist/services/playbook/playbookTestRunWorker.service'),
  enqueueTestRun: jest.fn(async () => undefined),
}));
const h = require('./helpers/playbooks');
const { createTestRun } = require('../dist/services/playbook/playbookTestRun.service');
const { enqueueTestRun } = require('../dist/services/playbook/playbookTestRunWorker.service');
const storage = require('../dist/services/contract/storage.service');

const PDF = Buffer.from('%PDF-1.4\n% LawScan test run sample\n');
const file = { buffer: PDF, originalname: 'hop-dong-mau.pdf', mimetype: 'application/pdf' };
const queued = jest.fn(async () => undefined);
let manager;
beforeAll(async () => {
  await h.start();
  manager = await h.account('manager');
});
afterAll(h.stop);
beforeEach(async () => {
  await h.reset();
  queued.mockReset().mockResolvedValue(undefined);
  enqueueTestRun.mockClear();
});
const upload = (user = manager, fields = { contractType: 'labor', ourParty: 'employee' }) => {
  const pending = h.call('post', '/playbook/test-runs', user);
  for (const [key, value] of Object.entries(fields)) pending.field(key, value);
  return pending.attach('file', PDF, { filename: 'hop-dong-mau.pdf', contentType: 'application/pdf' });
};

test('UTCID01: a Manager uploads a sample contract; a queued test run of the current drafts is created and audited', async () => {
  const response = await upload();
  expect(response.status).toBe(202);
  expect(response.body.data).toMatchObject({
    status: 'queued', fileName: 'hop-dong-mau.pdf', contractType: 'labor', ourParty: 'employee', baseVersion: '1.3.0', sourceRunId: null,
  });
  expect(response.headers.location).toBe(`/api/v1/playbook/test-runs/${response.body.data.id}`);
  expect(enqueueTestRun).toHaveBeenCalledWith(response.body.data.id);
  expect(storage.uploadPrivateFile).toHaveBeenCalled();
  expect(await h.AuditEventModel.findOne({ action: 'playbook.test_run' }).lean()).toMatchObject({ changes: { contractType: 'labor', reused: false } });
});

test('UTCID02: the run keeps the fingerprint of the draft prompts and expires after 7 days', async () => {
  const run = await createTestRun(manager.id, { contractType: 'labor', file }, queued);
  const stored = await h.PlaybookTestRunModel.findById(run.id).lean();
  expect(stored.promptFingerprint).toMatch(/^[a-f0-9]{64}$/);
  expect(stored.expiresAt.getTime() - Date.now()).toBeGreaterThan(6.9 * 24 * 60 * 60 * 1000);
});

test('UTCID03: a previous run whose text was read can be reused instead of uploading again', async () => {
  const first = await createTestRun(manager.id, { contractType: 'labor', file }, queued);
  await h.PlaybookTestRunModel.updateOne({ _id: first.id }, { $set: { extractedText: 'HỢP ĐỒNG LAO ĐỘNG ...', clausesJson: '[]' } });
  const again = await createTestRun(manager.id, { contractType: 'labor', sourceRunId: first.id }, queued);
  expect(again).toMatchObject({ sourceRunId: first.id, fileName: 'hop-dong-mau.pdf' });
  // The text is stored encrypted and read back through the model.
  expect((await h.PlaybookTestRunModel.findById(again.id).select('+extractedText')).extractedText).toBe('HỢP ĐỒNG LAO ĐỘNG ...');
});

test('UTCID04: giving both a file and a previous run, or neither, is rejected', async () => {
  const SOURCE_MISSING = 'Vui lòng tải lên một tệp hợp đồng hoặc chọn một lần chạy thử trước đó.';
  await h.expectError(createTestRun(manager.id, { contractType: 'labor' }, queued), SOURCE_MISSING, 400, 'PLAYBOOK_TEST_RUN_SOURCE');
  await h.expectError(createTestRun(manager.id, { contractType: 'labor', file, sourceRunId: h.missingId() }, queued), SOURCE_MISSING, 400, 'PLAYBOOK_TEST_RUN_SOURCE');
});

test('UTCID05: a previous run whose text was never read cannot be reused', async () => {
  const first = await createTestRun(manager.id, { contractType: 'labor', file }, queued);
  await h.expectError(createTestRun(manager.id, { contractType: 'labor', sourceRunId: first.id }, queued),
    'Lần chạy thử trước chưa đọc được nội dung hợp đồng.', 400, 'PLAYBOOK_TEST_RUN_SOURCE');
});

test('UTCID06: an unknown contract type or a party of another contract type is rejected', async () => {
  await h.expectError(createTestRun(manager.id, { contractType: 'loan', file }, queued), 'Loại hợp đồng "loan" không tồn tại.', 400, 'PLAYBOOK_CONTRACT_TYPE_UNKNOWN');
  await h.expectError(createTestRun(manager.id, { contractType: 'labor', ourParty: 'buyer', file }, queued),
    'Bên "buyer" không thuộc loại hợp đồng này.', 400, 'PLAYBOOK_TEST_RUN_PARTY_UNKNOWN');
});

test('UTCID07: the 21st run of a Manager within a day is refused', async () => {
  const active = await h.getActivePlaybook();
  await h.PlaybookTestRunModel.insertMany(Array.from({ length: 20 }, () => ({
    createdBy: manager._id, fileName: 'a.pdf', mimeType: 'application/pdf', contractType: 'labor', baseReleaseId: active.releaseId,
    baseVersion: active.version, candidateFingerprint: 'x', promptFingerprint: 'y', candidateJson: '{}', expiresAt: new Date(Date.now() + 86_400_000),
  })));
  await h.expectError(createTestRun(manager.id, { contractType: 'labor', file }, queued),
    'Mỗi ngày chỉ được chạy thử tối đa 20 lần. Vui lòng thử lại sau.', 429, 'PLAYBOOK_TEST_RUN_LIMIT');
});

test('UTCID08: drafts with problems cannot be test-run', async () => {
  await h.editWages(manager, (draft) => ({
    ...draft, checks: draft.checks.map((check, i) => (i ? check : { ...check, appliesTo: { ...(check.appliesTo ?? {}), contractTypes: ['loan'] } })),
  }));
  await h.expectError(createTestRun(manager.id, { contractType: 'labor', file }, queued), 'Bản nháp còn lỗi nên chưa thể chạy thử.', 400, 'PLAYBOOK_INVALID');
});

test('UTCID09: when the run cannot be queued it is removed with its uploaded file', async () => {
  queued.mockRejectedValueOnce(new Error('queue down'));
  await expect(createTestRun(manager.id, { contractType: 'labor', file }, queued)).rejects.toThrow('queue down');
  expect(await h.PlaybookTestRunModel.countDocuments()).toBe(0);
  expect(storage.deleteContractFile).toHaveBeenCalled();
});

test('UTCID10: an invalid contract type format and other roles are rejected by the API', async () => {
  expect((await upload(manager, { contractType: 'Labor Contract' })).status).toBe(400);
  expect((await upload(await h.account('owner'))).status).toBe(403);
});
