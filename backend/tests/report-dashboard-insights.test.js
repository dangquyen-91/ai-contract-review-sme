// Unit test cases for RPT-02 getDashboardInsights (UTCID01–UTCID09 in the test-case sheet).
// Records are written straight to the collections; the period is November 2026 up to "now".
const {
  start, stop, clearRecords, actor, insert, reviewRow, paymentRow, usageRow, expectError, id, MINUTE,
  ContractModel, ReviewModel, ExpertReviewModel, ExpertWorkRecordModel, LegalSourceModel, PaymentModel, UsageRunModel,
  OrganizationModel, UserModel,
} = require('./helpers/admin');
const { getDashboardInsights } = require('../dist/services/reporting/dashboard.service');

beforeAll(start);
afterAll(stop);
beforeEach(clearRecords);
const now = new Date('2026-11-15T05:00:00Z');
const monthStart = new Date('2026-10-31T17:00:00Z'); // 1 November 2026 in Vietnam
const inside = new Date('2026-11-10T02:00:00Z');
const month = { period: 'month' };
const insights = (who, query = month) => getDashboardInsights(who, query, now);

test('UTCID01: Staff see the organization totals, uploads and finished reviews of the period', async () => {
  const org = id();
  await insert(ContractModel, [
    { orgId: org, status: 'processing', createdAt: monthStart },
    { orgId: org, status: 'reviewed', createdAt: inside },
    { orgId: org, status: 'archived', createdAt: new Date(monthStart - 1) },
    { orgId: id(), status: 'reviewed', createdAt: inside },
  ]);
  await insert(ReviewModel, [reviewRow({ orgId: org, status: 'completed', finishedAt: inside }), reviewRow({ orgId: org, status: 'failed', finishedAt: inside })]);
  await insert(UsageRunModel, [usageRow({ orgId: org, status: 'succeeded', kind: 'analysis', units: 2, updatedAt: inside })]);
  const result = await insights(actor('staff', org));
  expect(result.scope).toEqual({ type: 'organization', id: String(org), mine: false });
  expect(result.period).toMatchObject({ kind: 'month', startDate: '2026-11-01', endDate: '2026-11-15', partial: true });
  expect(result.metrics).toEqual({ contracts: 3, processing: 1, openVerification: 0, uploads: 2, completed: 1, failed: 1, analysisUnits: 2 });
  expect(result.trend).toHaveLength(15);
  expect(result.trend.find((row) => row.date === '2026-11-10')).toEqual({ date: '2026-11-10', uploads: 1, completed: 1, failed: 1 });
});

test('UTCID02: a Staff member can narrow the figures to their own work', async () => {
  const org = id();
  const me = actor('staff', org);
  await insert(ContractModel, [
    { orgId: org, uploadedBy: id(me.sub), status: 'reviewed', createdAt: inside },
    { orgId: org, uploadedBy: id(), status: 'reviewed', createdAt: inside },
  ]);
  await insert(ReviewModel, [reviewRow({ orgId: org, requestedBy: id(me.sub), status: 'completed', finishedAt: inside }), reviewRow({ orgId: org, requestedBy: id(), status: 'completed', finishedAt: inside })]);
  const result = await insights(me, { ...month, mine: 'true' });
  expect(result.scope.mine).toBe(true);
  expect(result.metrics).toMatchObject({ contracts: 1, uploads: 1, completed: 1 });
});

test('UTCID03: a personal account sees only its own workspace', async () => {
  const me = actor('user');
  await insert(ContractModel, [{ orgId: id(me.sub), status: 'reviewed', createdAt: inside }, { orgId: id(), status: 'reviewed', createdAt: inside }]);
  const result = await insights(me);
  expect(result.scope).toEqual({ type: 'personal', id: me.sub, mine: false });
  expect(result.metrics).toMatchObject({ contracts: 1, uploads: 1 });
});

test('UTCID04: an Expert sees the queue and their finished verifications, each attempt counted once', async () => {
  const me = actor('expert');
  const expertId = id(me.sub);
  const approved = id();
  await insert(ExpertReviewModel, [
    { status: 'requested' },
    { status: 'in_progress', expertId },
    { _id: approved, status: 'approved', expertId, attempt: 1, assignedAt: new Date(inside - 60 * MINUTE), completedAt: inside },
    { status: 'returned', expertId, completedAt: inside },
  ].map(({ _id = id(), ...row }) => ({ _id, reviewId: id(), ...row })));
  await insert(ExpertWorkRecordModel, [{ expertReviewId: approved, attempt: 1, expertId, status: 'approved', assignedAt: new Date(inside - 60 * MINUTE), completedAt: inside }]);
  const result = await insights(me);
  expect(result.scope).toEqual({ type: 'expert', id: me.sub, mine: false });
  expect(result.metrics).toEqual({ waiting: 1, inProgress: 1, approved: 1, returned: 1, averageDurationMs: 60 * MINUTE });
});

test('UTCID05: a Manager sees the legal library and the receipts of the period', async () => {
  await OrganizationModel.create({ name: 'Công ty Báo Cáo' });
  await insert(LegalSourceModel, [
    { code: 'a', status: 'in_force', ingestion: { status: 'failed' }, updatedAt: inside },
    { code: 'b', status: 'repealed', ingestion: { status: 'queued' }, updatedAt: new Date(monthStart - 1) },
  ]);
  await insert(PaymentModel, [paymentRow({ status: 'paid', amount: 100_000, paidAt: inside, fulfilledAt: inside }), paymentRow({ status: 'paid', amount: 50_000, paidAt: inside, fulfilledAt: null })]);
  const result = await insights(actor('manager'));
  expect(result.scope.type).toBe('system');
  expect(result.metrics).toEqual({
    organizations: 1, legalSources: 2, inForce: 1, ingestionFailed: 1, ingestionPending: 1, updated: 1, paidAmount: 150_000, paidOrders: 2, unfulfilled: 1,
  });
  expect(result.distribution.find((row) => row.key === 'repealed').value).toBe(1);
});

test('UTCID06: an Administrator sees platform operations, receipts and stuck jobs', async () => {
  const org = await OrganizationModel.create({ name: 'Công ty Vận Hành' });
  await insert(UserModel, [{ email: 'con-hoat-dong@example.com' }, { email: 'da-xoa@example.com', deletedAt: inside }]);
  await insert(ContractModel, [{ orgId: org._id, createdAt: inside }]);
  await insert(ReviewModel, [
    reviewRow({ orgId: org._id, status: 'completed', createdAt: inside, startedAt: new Date(inside - MINUTE), finishedAt: inside }),
    reviewRow({ orgId: org._id, status: 'running', createdAt: new Date(now - 60 * MINUTE), startedAt: new Date(now - 30 * MINUTE) }),
  ]);
  await insert(PaymentModel, [paymentRow({ orgId: org._id, status: 'paid', amount: 50_000, paidAt: inside })]);
  const result = await insights(actor('administrator'));
  expect(result.metrics).toMatchObject({
    uploads: 1, completed: 1, successRate: 100, averageDurationMs: MINUTE, running: 1,
    organizations: 1, users: 1, receivedAmount: 50_000, paidOrders: 1, unfulfilled: 1, stuck: 1,
  });
  expect(result.distribution).toEqual([{ key: org.id, label: 'Công ty Vận Hành', value: 1 }]);
});

test('UTCID07: an organization role without an organization workspace is refused', async () => {
  await expectError(insights(actor('owner')), 'Cần chọn không gian tổ chức.', 403);
});

test('UTCID08: only Staff can narrow the figures to their own work', async () => {
  await expectError(insights(actor('owner', id()), { ...month, mine: 'true' }), 'Chỉ nhân viên tổ chức xem được báo cáo công việc của riêng mình.', 400);
});

test('UTCID09: a role without a dashboard is refused', async () => {
  await expectError(insights(actor('guest')), 'Vai trò không có trang tổng quan.', 403);
});
