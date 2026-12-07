import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load(file) {
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(new URL(file, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(source, { exports, Date, Map, Infinity });
  return exports;
}

const stats = load('../lib/review/verification-overview-stats.ts');
const HOUR = 3_600_000;
const now = Date.parse('2026-12-07T12:00:00Z');
const item = (id, hoursAgo, type) => ({
  _id: id,
  requestedAt: Number.isFinite(hoursAgo) ? new Date(now - hoursAgo * HOUR).toISOString() : 'not-a-date',
  contractId: type === null ? null : { _id: `c${id}`, title: `Hợp đồng ${id}`, type },
});

test('waiting requests fall into four fixed groups and skip invalid dates', () => {
  const buckets = stats.waitingTimeBuckets([
    item('a', 0.2, 'service'), item('b', 0.9, 'service'), item('c', 1, 'sales'),
    item('d', 23.9, 'sales'), item('e', 24, 'labor'), item('f', 50, 'labor'), item('g', NaN, 'labor'),
  ], now);
  assert.deepEqual(JSON.parse(JSON.stringify(buckets)).map(b => [b.key, b.value]), [
    ['lt1h', 2], ['h1to6', 1], ['h6to24', 1], ['gt24h', 2],
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(stats.waitingTimeBuckets([], now))).map(b => b.value), [0, 0, 0, 0]);
});

test('overdue requests are those waiting 24 hours or more, oldest first', () => {
  const overdue = stats.overdueRequests([item('a', 30, 'sales'), item('b', 2, 'sales'), item('c', 72, 'sales'), item('d', 24, 'sales')], now);
  assert.deepEqual(overdue.map(entry => entry._id), ['c', 'a', 'd']);
});

test('contract types are counted with unknown types grouped together', () => {
  const labels = { service: 'Cung ứng dịch vụ', sales: 'Mua bán hàng hóa' };
  const rows = stats.contractTypeBreakdown([
    item('a', 1, 'service'), item('b', 1, 'sales'), item('c', 1, 'service'), item('d', 1, 'mystery'), item('e', 1, null),
  ], labels);
  assert.deepEqual(JSON.parse(JSON.stringify(rows)), [
    { key: 'service', label: 'Cung ứng dịch vụ', value: 2 },
    { key: 'sales', label: 'Mua bán hàng hóa', value: 1 },
    { key: 'other', label: 'Chưa xác định loại', value: 2 },
  ]);
});

test('approval rate is null without finished verifications', () => {
  assert.equal(stats.approvalRate(0, 0), null);
  assert.equal(stats.approvalRate(null, undefined), null);
  assert.equal(stats.approvalRate(14, 2), 0.875);
});

test('wait labels and tones match the queue badges', () => {
  assert.equal(stats.formatWaitingTime(10_000), '1 phút');
  assert.equal(stats.formatWaitingTime(40 * 60_000), '40 phút');
  assert.equal(stats.formatWaitingTime(5 * HOUR), '5 giờ');
  assert.equal(stats.formatWaitingTime(24 * HOUR), '1 ngày');
  assert.equal(stats.formatWaitingTime(27 * HOUR), '1 ngày 3 giờ');
  assert.equal(stats.waitingTone(HOUR), 'neutral');
  assert.equal(stats.waitingTone(4 * HOUR), 'warning');
  assert.equal(stats.waitingTone(24 * HOUR), 'danger');
});
