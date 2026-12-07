// Unit test cases for ADM-08 cancelReviewAsAdministrator (UTCID01–UTCID05 in the test-case sheet).
// The review queue is a fake: by default no job waits in Redis and no worker is alive.
const { start, stop, ownerWithCompany, missingId, expectError, worker, id, MINUTE, ReviewModel, ContractModel, UsageRunModel } = require('./helpers/admin');
const { cancelReviewAsAdministrator } = require('../dist/services/review/review.service');

beforeAll(start);
afterAll(stop);
let company, owner, contract, sequence = 0;
beforeAll(async () => {
  ({ company, owner } = await ownerWithCompany('Công ty Hủy Tác Vụ'));
  contract = await ContractModel.create({ ownerType: 'organization', orgId: company._id, uploadedBy: owner._id, title: 'Hợp đồng dịch vụ', status: 'processing' });
});
beforeEach(() => {
  worker.removeIdleReviewJob.mockResolvedValue(false);
  worker.isReviewJobAlive.mockResolvedValue(false);
});
/** A review holding two reserved analysis units, as the review request leaves it. */
async function review(fields) {
  const run = await UsageRunModel.create({
    orgId: company._id, userId: owner._id, kind: 'analysis', units: 2, status: 'reserved', idempotencyKey: `cancel-run-${++sequence}`,
    fingerprint: 'fixture', periodId: id(), contractId: id(), leaseExpiresAt: new Date(Date.now() + MINUTE),
  });
  return ReviewModel.create({
    orgId: company._id, contractId: contract._id, versionId: id(), requestedBy: owner._id, idempotencyKey: `cancel-${sequence}`, usageRunId: run._id, ...fields,
  });
}
const runOf = async (job) => (await UsageRunModel.findById(job.usageRunId)).status;

test('UTCID01: a running job whose worker is gone is cancelled and its units are returned', async () => {
  const job = await review({ status: 'running', startedAt: new Date(Date.now() - 30 * MINUTE) });
  expect(await cancelReviewAsAdministrator(job.id)).toEqual({
    id: job.id, status: 'cancelled', orgId: company.id, contractTitle: 'Hợp đồng dịch vụ', previousStatus: 'running',
  });
  expect(await ReviewModel.findById(job._id).lean()).toMatchObject({ errorCode: 'CANCELLED', error: 'Tác vụ đã được quản trị viên hủy và hoàn lượt.' });
  expect(await runOf(job)).toBe('failed');
});

test('UTCID02: a job still waiting in the queue is taken off the queue and cancelled', async () => {
  worker.removeIdleReviewJob.mockResolvedValue(true);
  const job = await review({ status: 'queued' });
  expect(await cancelReviewAsAdministrator(job.id)).toMatchObject({ status: 'cancelled', previousStatus: 'queued' });
  expect((await ReviewModel.findById(job._id)).error).toBe('Yêu cầu rà soát đã được hủy.');
  expect(await runOf(job)).toBe('failed');
});

test('UTCID03: a job a live worker is processing is asked to stop and keeps its units until the worker ends', async () => {
  worker.isReviewJobAlive.mockResolvedValue(true);
  const job = await review({ status: 'running', startedAt: new Date() });
  expect(await cancelReviewAsAdministrator(job.id)).toMatchObject({ status: 'running', previousStatus: 'running' });
  expect((await ReviewModel.findById(job._id)).cancelRequested).toBe(true);
  expect(await runOf(job)).toBe('reserved');
});

test('UTCID04: a finished job cannot be cancelled', async () => {
  const job = await review({ status: 'completed', finishedAt: new Date() });
  await expectError(cancelReviewAsAdministrator(job.id), 'Yêu cầu rà soát đã kết thúc.', 409);
});

test('UTCID05: an unknown job is not found', async () => {
  await expectError(cancelReviewAsAdministrator(missingId()), 'Không tìm thấy yêu cầu rà soát.', 404);
});
