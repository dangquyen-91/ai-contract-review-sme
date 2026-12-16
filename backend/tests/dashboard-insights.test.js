process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1/unused';
process.env.JWT_ACCESS_SECRET = 'dashboard-insights-test';
process.env.JWT_REFRESH_SECRET = 'dashboard-insights-refresh';
process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.MONGOMS_DOWNLOAD_DIR = require('path').join(
  __dirname,
  '../node_modules/.cache/mongodb-memory-server',
);

const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { createApp } = require('../dist/app');
require('../dist/config/logger').logger.silent = true;
const { getDashboardInsights } = require('../dist/services/reporting/dashboard.service');
const { ContractModel } = require('../dist/models/contract.model');
const { ReviewModel } = require('../dist/models/review.model');
const { ExpertReviewModel } = require('../dist/models/expertReview.model');
const { ExpertWorkRecordModel } = require('../dist/models/expertWorkRecord.model');
const { LegalSourceModel } = require('../dist/models/legalSource.model');
const { OrganizationModel } = require('../dist/models/organization.model');
const { UserModel } = require('../dist/models/user.model');
const { MembershipModel } = require('../dist/models/membership.model');
const { PaymentModel } = require('../dist/models/payment.model');
const { PlanModel, UsageRunModel } = require('../dist/models/subscription.model');
const id = () => new mongoose.Types.ObjectId();
const now = new Date('2026-11-15T05:00:00Z');
const inside = new Date('2026-11-10T02:00:00Z');
const start = new Date('2026-10-31T17:00:00Z');
const query = { period: 'month' };
let mongo, app;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  app = createApp();
});
beforeEach(async () => {
  await Promise.all(
    Object.values(mongoose.connection.collections).map((collection) => collection.deleteMany({})),
  );
});
afterAll(async () => {
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
});

test('staff sees the organization, personal workspace sees only the actor, and period boundaries are half-open', async () => {
  const org = id(),
    other = id(),
    user = id();
  await ContractModel.collection.insertMany([
    { orgId: org, title: 'Team A', status: 'processing', createdAt: start },
    { orgId: org, title: 'Team B', status: 'reviewed', createdAt: inside },
    { orgId: org, title: 'Old', status: 'archived', createdAt: new Date(start - 1) },
    { orgId: org, title: 'Future', status: 'uploaded', createdAt: now },
    { orgId: other, title: 'Other company', status: 'reviewed', createdAt: inside },
    { orgId: user, title: 'My personal', status: 'reviewed', createdAt: inside },
  ]);
  await ReviewModel.collection.insertMany([
    { orgId: org, status: 'completed', finishedAt: inside },
    { orgId: org, status: 'failed', finishedAt: inside },
    { orgId: other, status: 'completed', finishedAt: inside },
    { orgId: user, status: 'completed', finishedAt: inside },
  ]);
  await UsageRunModel.collection.insertMany([
    { orgId: org, status: 'succeeded', kind: 'analysis', units: 2, updatedAt: inside },
    { orgId: org, status: 'reserved', kind: 'analysis', units: 8, updatedAt: inside },
    { orgId: other, status: 'succeeded', kind: 'analysis', units: 20, updatedAt: inside },
  ]);
  const staff = await getDashboardInsights(
    { sub: String(user), role: 'staff', orgId: String(org) },
    query,
    now,
  );
  expect(staff.scope).toEqual({ type: 'organization', id: String(org), mine: false });
  expect(staff.metrics).toMatchObject({
    contracts: 4,
    uploads: 2,
    completed: 1,
    failed: 1,
    analysisUnits: 2,
    processing: 1,
  });
  expect(staff.trend.reduce((sum, row) => sum + row.uploads, 0)).toBe(2);
  expect(staff.period.startDate).toBe('2026-11-01');
  expect(staff.period.toExclusive).toBe(now.toISOString());
  const personal = await getDashboardInsights(
    { sub: String(user), role: 'user' },
    query,
    now,
  );
  expect(personal.scope).toEqual({ type: 'personal', id: String(user), mine: false });
  expect(personal.metrics).toMatchObject({ contracts: 1, uploads: 1, completed: 1, failed: 0 });
  expect(personal.metrics.receivedAmount).toBeUndefined();
});

test('owner shares report formulas without financial data; administrator has actual counts and all open work', async () => {
  const org = id(),
    other = id(),
    user = id(),
    contract = id();
  await OrganizationModel.collection.insertMany([
    { _id: org, name: 'Mine' },
    { _id: other, name: 'Other' },
  ]);
  await ContractModel.collection.insertMany([
    { _id: contract, orgId: org, createdAt: inside },
    { orgId: other, createdAt: inside },
  ]);
  await ReviewModel.collection.insertMany([
    {
      orgId: org,
      contractId: contract,
      status: 'completed',
      startedAt: new Date(inside - 1000),
      finishedAt: inside,
      result: { issueCounts: { violations: 1, total: 1 } },
    },
    {
      orgId: org,
      contractId: contract,
      status: 'completed',
      startedAt: inside,
      finishedAt: new Date(inside.getTime() + 1000),
      result: { issueCounts: { unclear: 1, total: 1 } },
    },
    { orgId: org, status: 'running', createdAt: new Date(start - 10000) },
    { orgId: other, contractId: id(), status: 'failed', finishedAt: inside },
  ]);
  await PaymentModel.collection.insertMany([
    { orderCode: 9100000000001, orgId: other, status: 'paid', amount: 99000, currency: 'VND', paidAt: inside },
    { orderCode: 9100000000002, orgId: other, status: 'pending', amount: 50000, currency: 'VND', createdAt: inside },
  ]);
  const owner = await getDashboardInsights(
    { sub: String(user), role: 'owner', orgId: String(org) },
    query,
    now,
  );
  expect(owner.metrics).toMatchObject({
    uploads: 1,
    completed: 2,
    withViolations: 0,
    running: 1,
    successRate: 100,
  });
  // The later review of the same contract replaces the earlier violation.
  expect(owner.distribution.find((row) => row.key === 'withIssues').value).toBe(1);
  expect(owner.metrics.receivedAmount).toBeUndefined();
  expect(owner.metrics.unfulfilled).toBeUndefined();
  const admin = await getDashboardInsights(
    { sub: String(user), role: 'administrator' },
    query,
    now,
  );
  expect(admin.metrics).toMatchObject({
    organizations: 2,
    uploads: 2,
    failed: 1,
    receivedAmount: 99000,
    running: 1,
    unfulfilled: 1,
  });
});

test('expert totals exceed queue page limits and completed attempts survive reopens without double-counting', async () => {
  const me = id(),
    other = id(),
    sessionA = id(),
    sessionB = id();
  await ExpertReviewModel.collection.insertMany([
    ...Array.from({ length: 125 }, () => ({
      _id: id(),
      reviewId: id(),
      status: 'requested',
      requestedAt: inside,
    })),
    { _id: id(), reviewId: id(), expertId: me, status: 'in_progress', assignedAt: inside },
    { _id: id(), reviewId: id(), expertId: other, status: 'in_progress', assignedAt: inside },
    {
      _id: sessionA,
      reviewId: id(),
      expertId: me,
      status: 'approved',
      attempt: 1,
      assignedAt: new Date(inside - 60000),
      completedAt: inside,
    },
    {
      _id: sessionB,
      reviewId: id(),
      expertId: other,
      status: 'in_progress',
      attempt: 2,
      assignedAt: inside,
    },
  ]);
  await ExpertWorkRecordModel.collection.insertMany([
    {
      expertReviewId: sessionA,
      expertId: me,
      attempt: 1,
      status: 'approved',
      assignedAt: new Date(inside - 60000),
      completedAt: inside,
    },
    {
      expertReviewId: sessionB,
      expertId: me,
      attempt: 1,
      status: 'returned',
      assignedAt: new Date(inside - 120000),
      completedAt: inside,
    },
    { expertReviewId: id(), expertId: other, attempt: 1, status: 'approved', completedAt: inside },
    { expertReviewId: id(), expertId: me, attempt: 1, status: 'approved', completedAt: now },
  ]);
  const result = await getDashboardInsights({ sub: String(me), role: 'expert' }, query, now);
  expect(result.metrics).toEqual({
    waiting: 125,
    inProgress: 1,
    approved: 1,
    returned: 1,
    averageDurationMs: 90000,
  });
  expect(result.trend.reduce((sum, row) => sum + row.approved + row.returned, 0)).toBe(2);
  expect(JSON.stringify(result)).not.toContain('expertReviewId');
  expect(result.metrics.receivedAmount).toBeUndefined();
});

test('manager reports stored legal status and sources whose latest update is in the period', async () => {
  await LegalSourceModel.collection.insertMany([
    { code: 'source_a', status: 'in_force', ingestion: { status: 'completed' }, updatedAt: start },
    { code: 'source_b', status: 'amended', ingestion: { status: 'failed' }, updatedAt: inside },
    {
      code: 'source_c',
      status: 'repealed',
      ingestion: { status: 'paused' },
      updatedAt: new Date(start - 1),
    },
  ]);
  const result = await getDashboardInsights({ sub: String(id()), role: 'manager' }, query, now);
  expect(result.metrics).toMatchObject({
    legalSources: 3,
    inForce: 1,
    updated: 2,
    ingestionFailed: 1,
    ingestionPending: 1,
  });
  expect(result.trend.reduce((sum, row) => sum + row.updated, 0)).toBe(2);
  expect(result.metrics.receivedAmount).toBeUndefined();
  expect(Object.fromEntries(result.breakdowns.ingestion.map((row) => [row.key, row.value]))).toEqual({
    completed: 1, queued: 0, running: 0, paused: 1, failed: 1, none: 0,
  });
});

test('manager sees receipts paid in the period and orders still waiting for activation', async () => {
  const org = id();
  const row = (fields, index) => ({
    orderCode: 9300000000000 + index, orgId: org, createdBy: id(), idempotencyKey: `insight-${index}`,
    purpose: 'subscription', planCode: 'business_starter', action: 'purchase', currency: 'VND',
    amount: 499000, isOpen: false, expiresAt: inside, createdAt: inside, ...fields,
  });
  await PaymentModel.collection.insertMany([
    { status: 'paid', paidAt: inside, fulfilledAt: inside },
    { status: 'paid', paidAt: start, fulfilledAt: start, amount: 99000 },
    // Paid before the period: not a receipt of this period, still waiting for activation.
    { status: 'paid', paidAt: new Date(start - 1), fulfilledAt: null, amount: 199000 },
    { status: 'pending', paidAt: null },
    { status: 'cancelled', paidAt: null },
  ].map(row));
  const result = await getDashboardInsights({ sub: String(id()), role: 'manager' }, query, now);
  expect(result.metrics).toMatchObject({ paidAmount: 598000, paidOrders: 2, unfulfilled: 1 });
  expect(result.trend.reduce((sum, row) => sum + row.paidAmount, 0)).toBe(598000);
  expect(result.trend.reduce((sum, row) => sum + row.paidOrders, 0)).toBe(2);
  expect(result.breakdowns.payments).toEqual([
    { key: 'subscription', value: 598000, count: 2 },
    { key: 'top_up', value: 0, count: 0 },
    { key: 'contract_review', value: 0, count: 0 },
  ]);
  const admin = await getDashboardInsights({ sub: String(id()), role: 'administrator' }, query, now);
  expect(admin.metrics).toMatchObject({ receivedAmount: 598000, paidOrders: 2, unfulfilled: 1, stuck: 0 });
});

test('manager ranks contract types, plans, review hours, paying organizations, reviewers and payers', async () => {
  const org = id(), small = id(), alice = id(), bob = id(), carol = id();
  await OrganizationModel.collection.insertMany([
    { _id: org, name: 'Công ty A' },
    { _id: small, name: 'Công ty B' },
  ]);
  await UserModel.collection.insertMany([
    { _id: alice, name: 'Alice', email: 'alice@example.com' },
    { _id: bob, name: 'Bob', email: 'bob@example.com' },
    { _id: carol, name: 'Carol', email: 'carol@example.com' },
  ]);
  await PlanModel.collection.insertMany([
    { code: 'business_starter', name: 'Doanh nghiệp Khởi đầu' },
    { code: 'business_pro', name: 'Doanh nghiệp Pro' },
  ]);
  const lease = id(), service = id(), unknown = id();
  await ContractModel.collection.insertMany([
    { _id: lease, orgId: org, type: 'lease', createdAt: inside },
    { _id: service, orgId: org, type: 'service', createdAt: inside },
    { _id: unknown, orgId: org, createdAt: inside },
  ]);
  // 09:00 and 14:00 in Vietnam (UTC+7).
  const nine = new Date('2026-11-10T02:00:00Z');
  const two = new Date('2026-11-10T07:30:00Z');
  await ReviewModel.collection.insertMany([
    { contractId: lease, orgId: org, requestedBy: alice, status: 'completed', createdAt: nine, finishedAt: nine },
    { contractId: lease, orgId: org, requestedBy: alice, status: 'completed', createdAt: nine, finishedAt: nine },
    { contractId: service, orgId: org, requestedBy: bob, status: 'completed', createdAt: two, finishedAt: two },
    { contractId: unknown, orgId: org, requestedBy: bob, status: 'failed', createdAt: two, finishedAt: two },
    // Finished before the period: neither a review nor a request of this period.
    { contractId: service, orgId: org, requestedBy: carol, status: 'completed', createdAt: new Date(start - 1), finishedAt: new Date(start - 1) },
  ]);
  const order = (fields, index) => ({
    orderCode: 9400000000000 + index, idempotencyKey: `rank-${index}`, action: 'purchase', currency: 'VND',
    isOpen: false, expiresAt: inside, createdAt: inside, status: 'paid', paidAt: inside, fulfilledAt: inside, ...fields,
  });
  await PaymentModel.collection.insertMany([
    { orgId: org, createdBy: alice, purpose: 'subscription', planCode: 'business_pro', amount: 999000 },
    { orgId: small, createdBy: bob, purpose: 'subscription', planCode: 'business_starter', amount: 499000 },
    { orgId: small, createdBy: bob, purpose: 'subscription', planCode: 'business_starter', amount: 499000 },
    { orgId: small, createdBy: bob, purpose: 'top_up', packCode: 'analysis_10', amount: 100000 },
    // A personal account pays under its own user id: a payer, never a paying organization.
    { orgId: carol, createdBy: carol, purpose: 'contract_review', amount: 50000 },
    { orgId: org, createdBy: carol, purpose: 'subscription', planCode: 'business_pro', amount: 999000, status: 'pending', paidAt: null },
  ].map(order));
  const { breakdowns } = await getDashboardInsights({ sub: String(id()), role: 'manager' }, query, now);
  expect(breakdowns.contractTypes).toEqual([
    { key: 'lease', value: 2, count: 2 },
    { key: 'service', value: 1, count: 1 },
  ]);
  expect(breakdowns.plans).toEqual([
    { key: 'business_starter', label: 'Doanh nghiệp Khởi đầu', value: 2, count: 2, amount: 998000 },
    { key: 'business_pro', label: 'Doanh nghiệp Pro', value: 1, count: 1, amount: 999000 },
  ]);
  expect(breakdowns.reviewHours).toHaveLength(24);
  expect(breakdowns.reviewHours.filter((row) => row.value)).toEqual([
    { key: '9', value: 2 },
    { key: '14', value: 2 },
  ]);
  expect(breakdowns.topOrganizations).toEqual([
    { key: String(small), label: 'Công ty B', value: 1098000, count: 3 },
    { key: String(org), label: 'Công ty A', value: 999000, count: 1 },
  ]);
  expect(breakdowns.topReviewers).toEqual([
    { key: String(alice), label: 'Alice', detail: 'alice@example.com', value: 2, count: 2 },
    { key: String(bob), label: 'Bob', detail: 'bob@example.com', value: 1, count: 1 },
  ]);
  expect(breakdowns.topPayers.map((row) => [row.label, row.value, row.count])).toEqual([
    ['Bob', 1098000, 3],
    ['Alice', 999000, 1],
    ['Carol', 50000, 1],
  ]);
});

test('paying organizations with one tax code are one company; namesakes keep their own tax code', async () => {
  const first = id(), second = id(), namesake = id(), untaxed = id();
  await OrganizationModel.collection.insertMany([
    { _id: first, name: 'Bình Minh', taxCode: '0312345673-001' },
    { _id: second, name: 'BÌNH MINH', taxCode: '0312345673001' },
    { _id: namesake, name: 'Bình Minh', taxCode: '0101248141' },
    { _id: untaxed, name: 'Bình Minh' },
  ]);
  await PaymentModel.collection.insertMany(
    [[first, 600], [second, 500], [namesake, 400], [untaxed, 300]].map(([orgId, amount], index) => ({
      orgId, createdBy: id(), purpose: 'subscription', planCode: 'business_starter', amount,
      orderCode: 9500000000000 + index, idempotencyKey: `company-${index}`, action: 'purchase', currency: 'VND',
      isOpen: false, expiresAt: inside, createdAt: inside, status: 'paid', paidAt: inside, fulfilledAt: inside,
    })),
  );
  const { breakdowns } = await getDashboardInsights({ sub: String(id()), role: 'manager' }, query, now);
  expect(breakdowns.topOrganizations).toEqual([
    { key: String(first), label: 'Bình Minh', detail: 'MST 0312345673-001', value: 1100, count: 2 },
    { key: String(namesake), label: 'Bình Minh', detail: 'MST 0101248141', value: 400, count: 1 },
    { key: String(untaxed), label: 'Bình Minh', value: 300, count: 1 },
  ]);
});

test('deleted accounts leave the rankings to the next accounts but stay in the totals', async () => {
  const people = Array.from({ length: 5 }, () => id()), gone = id(), removed = id();
  await UserModel.collection.insertMany([
    ...people.map((_id, index) => ({ _id, name: `Người ${index}`, email: `rank-${index}@example.com` })),
    { _id: removed, name: 'Đã xóa', email: 'removed@example.com', deletedAt: inside },
  ]);
  const everyone = [gone, removed, ...people];
  await PaymentModel.collection.insertMany(everyone.map((user, index) => ({
    orgId: user, createdBy: user, purpose: 'subscription', planCode: 'personal_pro', amount: 1000 - index,
    orderCode: 9600000000000 + index, idempotencyKey: `deleted-${index}`, action: 'purchase', currency: 'VND',
    isOpen: false, expiresAt: inside, createdAt: inside, status: 'paid', paidAt: inside, fulfilledAt: inside,
  })));
  await ReviewModel.collection.insertMany(everyone.map((user) => ({
    contractId: id(), orgId: user, requestedBy: user, status: 'completed', createdAt: inside, finishedAt: inside,
  })));
  const { breakdowns, metrics } = await getDashboardInsights({ sub: String(id()), role: 'manager' }, query, now);
  expect(breakdowns.topPayers.map((row) => row.key)).toEqual(people.map(String));
  expect(breakdowns.topReviewers.map((row) => row.key).sort()).toEqual(people.map(String).sort());
  expect(metrics.paidOrders).toBe(7);
});

test('staff can narrow the organization report to their own work', async () => {
  const org = id(), me = id(), colleague = id();
  await ContractModel.collection.insertMany([
    { orgId: org, uploadedBy: me, status: 'reviewed', createdAt: inside },
    { orgId: org, uploadedBy: me, status: 'processing', createdAt: inside },
    { orgId: org, uploadedBy: colleague, status: 'reviewed', createdAt: inside },
  ]);
  await ReviewModel.collection.insertMany([
    { orgId: org, requestedBy: me, status: 'completed', finishedAt: inside },
    { orgId: org, requestedBy: colleague, status: 'completed', finishedAt: inside },
    { orgId: org, requestedBy: colleague, status: 'failed', finishedAt: inside },
  ]);
  await ExpertReviewModel.collection.insertMany([
    { orgId: org, requestedBy: colleague, status: 'requested' },
  ]);
  await UsageRunModel.collection.insertMany([
    { orgId: org, userId: me, kind: 'analysis', units: 2, status: 'succeeded', updatedAt: inside, idempotencyKey: 'mine-1' },
    { orgId: org, userId: colleague, kind: 'analysis', units: 3, status: 'succeeded', updatedAt: inside, idempotencyKey: 'mine-2' },
  ]);
  const staff = { sub: String(me), role: 'staff', orgId: String(org) };
  const all = await getDashboardInsights(staff, query, now);
  expect(all.scope.mine).toBe(false);
  expect(all.metrics).toMatchObject({ contracts: 3, uploads: 3, completed: 2, failed: 1, openVerification: 1, analysisUnits: 5 });
  const mine = await getDashboardInsights(staff, { ...query, mine: 'true' }, now);
  expect(mine.scope).toMatchObject({ type: 'organization', id: String(org), mine: true });
  expect(mine.metrics).toMatchObject({ contracts: 2, processing: 1, uploads: 2, completed: 1, failed: 0, openVerification: 0, analysisUnits: 2 });
});

test('only staff may narrow a report to their own work', async () => {
  for (const actor of [
    { sub: String(id()), role: 'owner', orgId: String(id()) },
    { sub: String(id()), role: 'user' },
    { sub: String(id()), role: 'manager' },
  ]) {
    await expect(getDashboardInsights(actor, { ...query, mine: 'true' }, now)).rejects.toMatchObject({ statusCode: 400 });
  }
});

test('empty expert durations are unknown; invalid organization roles fail closed', async () => {
  const expert = await getDashboardInsights(
    { sub: String(id()), role: 'expert' },
    { period: 'year' },
    now,
  );
  expect(expert.metrics.averageDurationMs).toBeNull();
  expect(expert.trend).toHaveLength(11);
  await expect(
    getDashboardInsights({ sub: String(id()), role: 'staff' }, query, now),
  ).rejects.toThrow();
});

test('HTTP authentication and strict filters cannot widen scope or grant operational reports to other roles', async () => {
  const user = await UserModel.create({
    name: 'Manager',
    email: 'dashboard@example.com',
    passwordHash: 'unused',
    platformRole: 'manager',
    emailVerifiedAt: now,
  });
  const token = jwt.sign(
    { sub: String(user._id), role: 'manager', permissionsVersion: 0 },
    process.env.JWT_ACCESS_SECRET,
  );
  await request(app).get('/api/v1/dashboard/insights').expect(401);
  for (const suffix of [
    '?period=day',
    `?organizationId=${id()}`,
    '?role=administrator',
    '?period=year&anchor=2020-01-01',
  ]) {
    await request(app)
      .get('/api/v1/dashboard/insights' + suffix)
      .set('Authorization', `Bearer ${token}`)
      .expect(400);
  }
  const response = await request(app)
    .get('/api/v1/dashboard/insights?period=month')
    .set('Authorization', `Bearer ${token}`)
    .expect(200);
  expect(response.body.data.role).toBe('manager');
  expect(response.headers['cache-control']).toBe('private, no-store');
  await request(app).get('/api/v1/reports').set('Authorization', `Bearer ${token}`).expect(403);
  const org = id();
  user.platformRole = undefined;
  await user.save();
  await MembershipModel.create({ userId: user._id, orgId: org, role: 'staff' });
  const staffToken = jwt.sign(
    { sub: String(user._id), role: 'staff', orgId: String(org), permissionsVersion: 0 },
    process.env.JWT_ACCESS_SECRET,
  );
  const staff = await request(app)
    .get('/api/v1/dashboard/insights')
    .set('Authorization', `Bearer ${staffToken}`)
    .expect(200);
  expect(staff.body.data.scope.id).toBe(String(org));
  await request(app)
    .get('/api/v1/reports')
    .set('Authorization', `Bearer ${staffToken}`)
    .expect(403);
});
