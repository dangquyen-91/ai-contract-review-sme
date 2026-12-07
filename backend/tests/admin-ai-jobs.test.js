// Unit test cases for ADM-07 listAiJobs (UTCID01–UTCID08 in the test-case sheet).
const {
  start, stop, clearRecords, account, ownerWithCompany, insert, reviewRow, id, MINUTE, ReviewModel, ContractModel,
} = require('./helpers/admin');
const { listAiJobs, STUCK_RUNNING_MS } = require('../dist/services/reporting/aiJobs.service');

beforeAll(start);
afterAll(stop);
const now = new Date('2026-11-29T05:00:00Z');
const ago = (ms) => new Date(now.getTime() - ms);
let company, owner, contract, user, jobs;
beforeAll(async () => {
  await clearRecords();
  ({ company, owner } = await ownerWithCompany('Công ty Giám Sát AI'));
  user = await account('user', undefined, { name: 'Đỗ Cá Nhân' });
  contract = await ContractModel.create({ ownerType: 'organization', orgId: company._id, uploadedBy: owner._id, title: 'Hợp đồng thuê kho', status: 'reviewed' });
  const row = (fields) => reviewRow({ orgId: company._id, contractId: contract._id, requestedBy: owner._id, ...fields });
  jobs = {
    completed: row({ status: 'completed', createdAt: ago(10 * MINUTE), startedAt: ago(9 * MINUTE), finishedAt: ago(7 * MINUTE), currentStage: 'risk_detection' }),
    stuck: row({ status: 'running', createdAt: ago(40 * MINUTE), startedAt: ago(STUCK_RUNNING_MS + MINUTE) }),
    queued: row({ status: 'queued', createdAt: ago(MINUTE) }),
    failed: row({ status: 'failed', createdAt: ago(5 * MINUTE), finishedAt: ago(4 * MINUTE), errorCode: 'AI_OVERLOADED', error: 'AI quá tải' }),
    personal: reviewRow({ orgId: user._id, contractId: id(), requestedBy: user._id, status: 'completed', createdAt: ago(20 * MINUTE), finishedAt: ago(19 * MINUTE) }),
    orphan: reviewRow({ orgId: id(), contractId: id(), requestedBy: id(), status: 'cancelled', createdAt: ago(30 * MINUTE), finishedAt: ago(29 * MINUTE) }),
  };
  await insert(ReviewModel, Object.values(jobs));
});
const ids = async (filters, page = 1, limit = 20) => (await listAiJobs(page, limit, filters, now)).items.map((item) => item.id);
const idOf = (name) => String(jobs[name]._id);

test('UTCID01: jobs are listed newest first with the account, contract title, requester and timing, without contract text', async () => {
  const { items, total } = await listAiJobs(1, 20, {}, now);
  expect(total).toBe(6);
  expect(items.map((item) => item.id)).toEqual(['queued', 'failed', 'completed', 'personal', 'orphan', 'stuck'].map(idOf));
  expect(items.find((item) => item.id === idOf('completed'))).toMatchObject({
    account: { id: company.id, type: 'organization', name: 'Công ty Giám Sát AI' }, contractTitle: 'Hợp đồng thuê kho',
    requestedBy: { name: owner.name, email: owner.email }, status: 'completed', stuck: false, currentStage: 'risk_detection', durationMs: 2 * MINUTE,
  });
  expect(JSON.stringify(items)).not.toMatch(/extractedText|usageRunId|idempotencyKey/);
});

test('UTCID02: a personal job shows the person, and deleted accounts and contracts are labelled', async () => {
  const { items } = await listAiJobs(1, 20, {}, now);
  expect(items.find((item) => item.id === idOf('personal')).account).toEqual({ id: user.id, type: 'personal', name: 'Đỗ Cá Nhân' });
  expect(items.find((item) => item.id === idOf('orphan'))).toMatchObject({ account: { type: 'personal', name: 'Tài khoản đã xóa' }, contractTitle: 'Hợp đồng đã xóa', requestedBy: null, durationMs: null });
});

test('UTCID03: jobs can be filtered by status', async () => {
  expect(await ids({ status: 'queued' })).toEqual([idOf('queued')]);
});

test('UTCID04: the stuck filter keeps jobs running or waiting far too long', async () => {
  expect(await ids({ status: 'stuck' })).toEqual([idOf('stuck')]);
  expect((await listAiJobs(1, 20, { status: 'stuck' }, now)).items[0].stuck).toBe(true);
});

test('UTCID05: jobs can be filtered by error cause', async () => {
  const { items } = await listAiJobs(1, 20, { errorCode: 'AI_OVERLOADED' }, now);
  expect(items.map((item) => [item.id, item.error])).toEqual([[idOf('failed'), 'AI quá tải']]);
});

test('UTCID06: the search matches the organization, the requester or the contract title', async () => {
  expect(await ids({ search: 'giám sát ai' })).toHaveLength(4);
  expect(await ids({ search: user.email })).toEqual([idOf('personal')]);
  expect(await ids({ search: 'thuê kho', status: 'failed' })).toEqual([idOf('failed')]);
});

test('UTCID07: a search without matches or with special characters gives no job', async () => {
  expect(await ids({ search: 'khong-co-gi' })).toEqual([]);
  expect(await ids({ search: '.*(' })).toEqual([]);
});

test('UTCID08: jobs are split into pages and the total counts every match', async () => {
  const page = await listAiJobs(2, 4, {}, now);
  expect(page.total).toBe(6);
  expect(page.items.map((item) => item.id)).toEqual(['orphan', 'stuck'].map(idOf));
});
