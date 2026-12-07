// Unit test cases for ADM-06 getAiJobOverview (UTCID01–UTCID07 in the test-case sheet).
const { start, stop, clearRecords, insert, reviewRow, usageRow, id, MINUTE, ReviewModel, UsageRunModel } = require('./helpers/admin');
const { getAiJobOverview, STUCK_RUNNING_MS, STUCK_QUEUED_MS } = require('../dist/services/reporting/aiJobs.service');

beforeAll(start);
afterAll(stop);
beforeEach(clearRecords);
const now = new Date('2026-11-29T05:00:00Z');
const ago = (ms) => new Date(now.getTime() - ms);
const HOUR = 60 * MINUTE;
const reviews = (...rows) => insert(ReviewModel, rows.map((row) => reviewRow({ orgId: id(), ...row })));

test('UTCID01: the queue counts queued and running jobs', async () => {
  await reviews({ status: 'queued', createdAt: ago(MINUTE) }, { status: 'queued', createdAt: ago(MINUTE) }, { status: 'running', createdAt: ago(MINUTE), startedAt: ago(MINUTE) });
  expect(await getAiJobOverview(now)).toMatchObject({ computedAt: now, queued: 2, running: 1, stuck: 0 });
});

test('UTCID02: jobs running over 20 minutes or queued over 30 minutes are counted as stuck', async () => {
  await reviews(
    { status: 'running', startedAt: ago(STUCK_RUNNING_MS + 1) },
    { status: 'queued', createdAt: ago(STUCK_QUEUED_MS + 1) },
    { status: 'running', startedAt: ago(STUCK_RUNNING_MS) },
    { status: 'queued', createdAt: ago(STUCK_QUEUED_MS) },
  );
  expect((await getAiJobOverview(now)).stuck).toBe(2);
});

test('UTCID03: the last 24 hours give the outcomes, success rate and average duration of completed jobs', async () => {
  await reviews(
    { status: 'completed', startedAt: ago(5 * MINUTE), finishedAt: ago(MINUTE) },
    { status: 'completed', startedAt: ago(3 * MINUTE), finishedAt: ago(MINUTE) },
    { status: 'completed', finishedAt: ago(MINUTE) },
    { status: 'failed', startedAt: ago(10 * MINUTE), finishedAt: ago(MINUTE), errorCode: 'AI_OVERLOADED' },
    { status: 'cancelled', finishedAt: ago(MINUTE) },
  );
  const { last24h } = await getAiJobOverview(now);
  expect(last24h).toEqual({ completed: 3, failed: 1, cancelled: 1, successRate: 75, averageDurationMs: 3 * MINUTE });
});

test('UTCID04: jobs finished more than 24 hours ago are left out', async () => {
  await reviews({ status: 'completed', finishedAt: ago(24 * HOUR + 1) }, { status: 'failed', finishedAt: ago(24 * HOUR) });
  expect((await getAiJobOverview(now)).last24h).toMatchObject({ completed: 0, failed: 1, successRate: 0 });
});

test('UTCID05: failures are grouped by cause, most frequent first, with unknown causes named', async () => {
  await reviews(
    { status: 'failed', finishedAt: ago(MINUTE), errorCode: 'EXTRACTION_FAILED' },
    { status: 'failed', finishedAt: ago(MINUTE), errorCode: 'AI_OVERLOADED' },
    { status: 'failed', finishedAt: ago(MINUTE), errorCode: 'AI_OVERLOADED' },
    { status: 'failed', finishedAt: ago(MINUTE) },
  );
  const { errors } = await getAiJobOverview(now);
  expect(errors[0]).toEqual({ code: 'AI_OVERLOADED', count: 2 });
  expect(errors.slice(1)).toEqual(expect.arrayContaining([{ code: 'EXTRACTION_FAILED', count: 1 }, { code: 'UNKNOWN', count: 1 }]));
});

test('UTCID06: AI usage is counted by kind; only succeeded runs count units and reserved runs are left out', async () => {
  await insert(UsageRunModel, [
    usageRow({ kind: 'chat', status: 'succeeded', units: 1, updatedAt: ago(MINUTE) }),
    usageRow({ kind: 'chat', status: 'succeeded', units: 1, updatedAt: ago(MINUTE) }),
    usageRow({ kind: 'analysis', status: 'failed', units: 4, updatedAt: ago(MINUTE) }),
    usageRow({ kind: 'drafting', status: 'reserved', units: 1, updatedAt: ago(MINUTE) }),
  ]);
  expect((await getAiJobOverview(now)).usage).toEqual([
    { kind: 'analysis', succeeded: 0, failed: 1, units: 0 },
    { kind: 'chat', succeeded: 2, failed: 0, units: 2 },
    { kind: 'drafting', succeeded: 0, failed: 0, units: 0 },
  ]);
});

test('UTCID07: with no AI work the rates are unknown and every count is zero', async () => {
  expect(await getAiJobOverview(now)).toMatchObject({
    queued: 0, running: 0, stuck: 0, errors: [],
    last24h: { completed: 0, failed: 0, cancelled: 0, successRate: null, averageDurationMs: null },
  });
});
