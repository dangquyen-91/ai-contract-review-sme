// Unit test cases for RPT-03 getReports (UTCID01–UTCID07 in the test-case sheet).
// "Now" is 10:00 on 10 November 2026 in Vietnam; one report day runs from 00:00 to 24:00 Vietnam time.
const {
  start, stop, clearRecords, actor, insert, reviewRow, paymentRow, usageRow, expectError, id, MINUTE,
  ContractModel, ReviewModel, PaymentModel, UsageRunModel, OrganizationModel,
} = require('./helpers/admin');
const { getReports } = require('../dist/services/reporting/reports.service');

beforeAll(start);
afterAll(stop);
beforeEach(clearRecords);
const now = new Date('2026-11-10T03:00:00Z');
const dayStart = new Date('2026-11-09T17:00:00Z');
const dayEnd = new Date('2026-11-10T17:00:00Z');
const inside = new Date('2026-11-10T02:00:00Z');
const admin = actor('administrator');
const VIOLATION = { violations: 1, total: 1 };
const CLEAN = { total: 0 };

test('UTCID01: an Administrator report counts uploads, review outcomes, latest issues per contract, receipts and units of the day', async () => {
  const org = await OrganizationModel.create({ name: 'Công ty Số Liệu' });
  const a = id(), b = id();
  await insert(ContractModel, [
    { orgId: org._id, createdAt: dayStart },
    { orgId: org._id, createdAt: new Date(dayEnd - 1) },
    { orgId: org._id, createdAt: dayEnd },
  ]);
  await insert(ReviewModel, [
    reviewRow({ orgId: org._id, contractId: a, status: 'completed', startedAt: new Date(dayStart - 0), finishedAt: new Date(dayStart.getTime() + MINUTE), result: { issueCounts: VIOLATION } }),
    reviewRow({ orgId: org._id, contractId: a, status: 'completed', startedAt: new Date(inside - 3 * MINUTE), finishedAt: inside, result: { issueCounts: CLEAN } }),
    reviewRow({ orgId: org._id, contractId: b, status: 'failed', finishedAt: inside }),
    reviewRow({ orgId: org._id, contractId: b, status: 'cancelled', finishedAt: inside }),
    reviewRow({ orgId: org._id, status: 'queued', createdAt: inside }),
  ]);
  await insert(PaymentModel, [
    paymentRow({ orgId: org._id, status: 'paid', amount: 99_000, paidAt: inside, fulfilledAt: inside }),
    paymentRow({ orgId: org._id, status: 'pending', amount: 999_000, paidAt: inside }),
  ]);
  await insert(UsageRunModel, [
    usageRow({ orgId: org._id, status: 'succeeded', kind: 'analysis', units: 3, updatedAt: inside }),
    usageRow({ orgId: org._id, status: 'failed', kind: 'analysis', units: 9, updatedAt: inside }),
  ]);
  const report = await getReports(admin, 1, undefined, now);
  expect(report.scope).toEqual({ type: 'system', organizationId: null });
  expect(report.period).toMatchObject({ days: 1, startDate: '2026-11-10', endDate: '2026-11-10', from: dayStart, toExclusive: dayEnd });
  expect(report.uploadedContracts).toBe(2);
  expect(report.reviews).toMatchObject({ completed: 2, failed: 1, cancelled: 1, finished: 3, queued: 1, averageDurationMs: 2 * MINUTE });
  expect(report.reviews.successRate).toBeCloseTo((2 / 3) * 100);
  expect(report.issues).toMatchObject({ withViolations: 0, noIssues: 1, checkedContracts: 1, violationRate: 0 });
  expect(report.payments).toEqual({ amount: 99_000, count: 1, unfulfilled: 0 });
  expect(report.consumedUnits).toEqual({ analysis: 3, chat: 0, drafting: 0 });
  expect(report.usage).toEqual([{ id: org.id, name: 'Công ty Số Liệu', completed: 2, failed: 1, total: 3 }]);
});

test('UTCID02: an Owner report covers only the organization and never shows receipts', async () => {
  const own = await OrganizationModel.create({ name: 'Công ty Của Tôi' });
  const other = await OrganizationModel.create({ name: 'Công ty Khác' });
  await insert(ContractModel, [{ orgId: own._id, createdAt: inside }, { orgId: other._id, createdAt: inside }]);
  const report = await getReports(actor('owner', own._id), 1, undefined, now);
  expect(report).toMatchObject({ role: 'owner', scope: { type: 'organization', organizationId: own.id }, uploadedContracts: 1, payments: null });
  expect(report.organizations).toEqual([{ id: own.id, name: 'Công ty Của Tôi' }]);
});

test('UTCID03: personal accounts are grouped into one unnamed row of the ranking', async () => {
  await insert(ReviewModel, [
    reviewRow({ orgId: id(), status: 'completed', finishedAt: inside }),
    reviewRow({ orgId: id(), status: 'failed', finishedAt: inside }),
  ]);
  const report = await getReports(admin, 1, undefined, now);
  expect(report.usage).toEqual([{ id: 'personal', name: 'Tài khoản cá nhân (2 tài khoản)', completed: 1, failed: 1, total: 2 }]);
});

test('UTCID04: an empty period never invents rates', async () => {
  const report = await getReports(admin, 7, undefined, now);
  expect(report.reviews).toMatchObject({ finished: 0, successRate: null, averageDurationMs: null });
  expect(report.issues.violationRate).toBeNull();
  expect(report.daily).toHaveLength(7);
  expect(report.daily[0].date).toBe('2026-11-04');
});

test('UTCID05: an Owner cannot read another organization', async () => {
  const own = await OrganizationModel.create({ name: 'Công ty A' });
  await expectError(getReports(actor('owner', own._id), 1, String(id()), now), 'Bạn chỉ được xem báo cáo của tổ chức mình.', 403);
});

test('UTCID06: Staff, personal users, Managers and Experts cannot read reports', async () => {
  for (const role of ['staff', 'user', 'manager', 'expert'])
    await expectError(getReports(actor(role, role === 'staff' ? id() : undefined), 1, undefined, now), 'Chỉ Admin hoặc Owner được xem báo cáo.', 403);
});

test('UTCID07: a report covers between 1 and 90 days', async () => {
  expect((await getReports(admin, 90, undefined, now)).daily).toHaveLength(90);
  expect(() => getReports(admin, 91, undefined, now)).toThrow(new RangeError('Invalid report period'));
  expect(() => getReports(admin, 0, undefined, now)).toThrow(new RangeError('Invalid report period'));
});

test('UTCID08: a system-wide Administrator report adds the estimated AI cost of its days; scoped reports never show it', async () => {
  const { AiTokenUsageModel } = require('../dist/models/aiUsage.model');
  const { env } = require('../dist/config/env');
  await AiTokenUsageModel.deleteMany({});
  const usage = (day, feature, costUsd) => ({ day, model: 'gemini-3.1-flash-lite', feature, calls: 2, inputTokens: 100, outputTokens: 10, costUsd });
  await AiTokenUsageModel.create([
    usage('2026-11-10', 'analysis', 0.5),
    usage('2026-11-10', 'content', 0.25),
    usage('2026-11-09', 'chat', 1),
    usage('2026-11-11', 'analysis', 9),
  ]);
  await insert(UsageRunModel, [usageRow({ orgId: id(), status: 'succeeded', kind: 'analysis', units: 4, updatedAt: inside })]);

  const report = await getReports(admin, 1, undefined, now);
  const vnd = (usd) => Math.round(usd * env.USD_VND_RATE);
  expect(report.aiCost).toMatchObject({ calls: 4, inputTokens: 200, outputTokens: 20, costVnd: vnd(0.75) });
  const analysis = report.aiCost.features.find((row) => row.feature === 'analysis');
  expect(analysis).toMatchObject({ costVnd: vnd(0.5), units: 4, costPerUnitVnd: Math.round(vnd(0.5) / 4) });
  expect(report.aiCost.features.find((row) => row.feature === 'content')).toMatchObject({ units: null, costPerUnitVnd: null });
  expect(report.chartDays[0].aiCostVnd).toBe(vnd(0.75));

  const org = await OrganizationModel.create({ name: 'Công ty Lọc' });
  expect((await getReports(admin, 1, org.id, now)).aiCost).toBeNull();
  expect((await getReports(actor('owner', org._id), 1, undefined, now)).aiCost).toBeNull();
  expect((await getReports(actor('owner', org._id), 1, undefined, now)).chartDays[0].aiCostVnd).toBeNull();
  await AiTokenUsageModel.deleteMany({});
});
