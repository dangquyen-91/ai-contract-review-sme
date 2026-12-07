// Unit test cases for RPT-04 getComparedReports (UTCID01–UTCID10 in the test-case sheet).
// "Now" is 10:00 on 10 November 2026 in Vietnam, so the current month is partial.
const { start, stop, clearRecords, actor, insert, expectError, id, ContractModel, OrganizationModel } = require('./helpers/admin');
const { getComparedReports } = require('../dist/services/reporting/reports.service');

beforeAll(start);
afterAll(stop);
beforeEach(clearRecords);
const now = new Date('2026-11-10T03:00:00Z');
const admin = actor('administrator');
const compare = (who, options) => getComparedReports(who, options, now);
const uploads = (orgId, ...dates) => insert(ContractModel, dates.map((createdAt) => ({ orgId, createdAt: new Date(createdAt) })));
const total = (buckets, side) => buckets.reduce((sum, row) => sum + (row[side]?.uploads ?? 0), 0);

test('UTCID01: the month so far is compared with the same days of the previous month', async () => {
  const org = id();
  await uploads(org, '2026-11-02T02:00:00Z', '2026-11-09T02:00:00Z', '2026-10-09T02:00:00Z', '2026-10-20T02:00:00Z');
  const report = await compare(admin, { period: 'month', anchor: '2026-11-10', comparison: 'previous' });
  expect(report.period).toMatchObject({ kind: 'month', startDate: '2026-11-01', endDate: '2026-11-10', partial: true, nominalEndDate: '2026-11-30' });
  expect(report.comparison.period).toMatchObject({ startDate: '2026-10-01', endDate: '2026-10-10', partial: true });
  expect(report.comparison.changes.uploads).toEqual({ current: 2, previous: 1, difference: 1, changePercent: 100, unit: 'percent', status: 'comparable' });
});

test('UTCID02: a period can be compared with the same period of the previous year', async () => {
  await uploads(id(), '2025-10-15T02:00:00Z', '2024-10-15T02:00:00Z', '2024-10-16T02:00:00Z');
  const report = await compare(admin, { period: 'month', anchor: '2025-10-01', comparison: 'year' });
  expect(report.period).toMatchObject({ startDate: '2025-10-01', endDate: '2025-10-31', partial: false });
  expect(report.comparison).toMatchObject({ mode: 'year', period: { startDate: '2024-10-01', endDate: '2024-10-31' } });
  expect(report.comparison.changes.uploads).toMatchObject({ current: 1, previous: 2, difference: -1, changePercent: -50 });
});

test('UTCID03: without a comparison only the current period is computed', async () => {
  const report = await compare(admin, { period: 'week', anchor: '2026-11-10', comparison: 'none' });
  expect(report.period.startDate).toBe('2026-11-09');
  expect(report.comparison).toMatchObject({ mode: 'none', period: null, previousIssues: null });
  expect(report.comparison.changes.uploads.status).toBe('no_data');
  expect(report.trend.buckets.every((row) => row.previous === null)).toBe(true);
});

test('UTCID04: the trend groups both periods into weeks', async () => {
  await uploads(id(), '2026-11-02T02:00:00Z', '2026-11-09T02:00:00Z', '2026-10-05T02:00:00Z');
  const report = await compare(admin, { period: 'month', anchor: '2026-11-10', granularity: 'week' });
  expect(report.trend.granularity).toBe('week');
  expect(total(report.trend.buckets, 'current')).toBe(2);
  expect(total(report.trend.buckets, 'previous')).toBe(1);
});

test('UTCID05: the trend picks days, weeks or months from the length of the period', async () => {
  expect((await compare(admin, { period: 'month', anchor: '2026-10-01' })).trend.granularity).toBe('day');
  expect((await compare(admin, { period: 'quarter', anchor: '2026-07-01' })).trend.granularity).toBe('week');
  expect((await compare(admin, { period: 'year', anchor: '2025-01-01' })).trend.granularity).toBe('month');
});

test('UTCID06: rates change in percentage points and a zero baseline is not a percentage', async () => {
  await uploads(id(), '2026-11-02T02:00:00Z');
  const report = await compare(admin, { period: 'month', anchor: '2026-11-10' });
  expect(report.comparison.changes.uploads).toMatchObject({ current: 1, previous: 0, changePercent: null, status: 'no_baseline' });
  expect(report.comparison.changes.success).toMatchObject({ current: null, unit: 'percentage_points', status: 'no_data' });
});

test('UTCID07: an Owner comparison stays inside the organization and has no receipts', async () => {
  const own = await OrganizationModel.create({ name: 'Công ty So Sánh' });
  await uploads(own._id, '2026-11-02T02:00:00Z');
  await uploads(id(), '2026-11-02T02:00:00Z');
  const report = await compare(actor('owner', own._id), { period: 'month', anchor: '2026-11-10' });
  expect(report.uploadedContracts).toBe(1);
  expect(report.payments).toBeNull();
  expect(report.comparison.changes.payments.status).toBe('no_data');
});

test('UTCID08: an Owner cannot compare another organization', async () => {
  const own = await OrganizationModel.create({ name: 'Công ty B' });
  await expectError(compare(actor('owner', own._id), { period: 'month', organizationId: String(id()) }), 'Bạn chỉ được xem báo cáo của tổ chức mình.', 403);
});

test('UTCID09: a custom period needs a valid start and end within 366 days', async () => {
  await expectError(compare(admin, { period: 'custom', start: '2026-11-01' }), 'Hãy chọn ngày bắt đầu và kết thúc.', 400);
  await expectError(compare(admin, { period: 'custom', start: '2025-01-01', end: '2026-11-01' }), 'Khoảng ngày tối đa 366 ngày và không vượt quá hôm nay.', 400);
  await expectError(compare(admin, { period: 'month', anchor: '2026-02-30' }), 'Ngày báo cáo không hợp lệ.', 400);
});

test('UTCID10: a period that has not started yet is refused', async () => {
  await expectError(compare(admin, { period: 'month', anchor: '2026-12-01' }), 'Kỳ báo cáo chưa bắt đầu.', 400);
});
