import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { fileURLToPath } from 'node:url';
import { dashboardInsightsFixture } from './fixtures/dashboard-insights.mjs';
import { calendarReportFixture } from './fixtures/report.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
function load(file, dependencies = {}, globals = {}, cache = new Map()) {
  const absolute = path.resolve(root, file);
  if (cache.has(absolute)) return cache.get(absolute);
  const exports = {}; cache.set(absolute, exports);
  const code = ts.transpileModule(fs.readFileSync(absolute, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const require = key => {
    if (key in dependencies) return dependencies[key];
    if (key === 'exceljs') return ExcelJS;
    if (key === 'jszip') return JSZip;
    return load(key.startsWith('@/') ? key.slice(2) + '.ts' : path.relative(root, path.resolve(path.dirname(absolute), key + '.ts')), dependencies, globals, cache);
  };
  vm.runInNewContext(code, { exports, require, Date, Intl, Uint8Array, ArrayBuffer, Blob, ...globals });
  return exports;
}
const shared = new Map();
const { insightExcel } = load('lib/reports/insight-excel.ts', {}, {}, shared);
const { reportExcel } = load('lib/reports/report-excel.ts', {}, {}, shared);
const { excelFormats } = load('lib/reports/excel-workbook.ts', {}, {}, shared);
const { excelWorkbookBytes } = load('lib/reports/excel-charts.ts', {}, {}, shared);
async function chartParts(book) {
  const zip = await JSZip.loadAsync(await excelWorkbookBytes(book));
  const files = Object.keys(zip.files);
  const read = name => zip.file(name).async('string');
  const charts = await Promise.all(files.filter(name => /^xl\/charts\/chart\d+\.xml$/.test(name)).sort().map(read));
  return { zip, files, read, charts };
}
async function reopen(book) {
  const result = new ExcelJS.Workbook();
  await result.xlsx.load(await book.xlsx.writeBuffer());
  return result;
}
function find(sheet, label, column = 2) {
  let cell;
  sheet.eachRow(row => { if (row.getCell(1).value === label) cell = row.getCell(column); });
  assert.ok(cell, `Missing ${label}`);
  return cell;
}
function text(book) {
  const cells = [];
  book.eachSheet(sheet => sheet.eachRow(row => row.eachCell(cell => { if (typeof cell.value === 'string') cells.push(cell.value); })));
  return cells.join('\n');
}

test('five allowed dashboards export three styled sheets and preserve typed numbers, percentages, money and Vietnam dates', async () => {
  for (const role of ['administrator', 'owner', 'expert', 'manager', 'user']) {
    const book = await reopen(insightExcel(dashboardInsightsFixture(role)));
    assert.deepEqual(book.worksheets.map(sheet => sheet.name), ['Tổng quan', 'Xu hướng', 'Chi tiết']);
    const summary = book.getWorksheet('Tổng quan');
    assert.ok(summary.getCell('B7').value, `${role}: ${JSON.stringify(summary.getRows(5, 6).map(row => row.values))}`);
    assert.equal(summary.getCell('B7').value.toISOString(), '2026-11-01T00:00:00.000Z');
    assert.equal(summary.getCell('B10').value.toISOString(), '2026-11-15T12:00:00.000Z');
    assert.equal(summary.getCell('B7').numFmt, 'dd/mm/yyyy');
    assert.equal(summary.getCell('A13').font.color.argb, 'FFFFFFFF');
    assert.equal(summary.getCell('A13').fill.fgColor.argb, 'FF1E40AF');
    assert.equal(book.getWorksheet('Xu hướng').views[0].ySplit, 5);
    assert.equal(book.getWorksheet('Chi tiết').views[0].showGridLines, false);
    if (['administrator', 'owner'].includes(role)) {
      assert.equal(find(summary, 'Tỷ lệ thành công').value, (34 / 37 * 100) / 100);
      assert.equal(find(summary, 'Tỷ lệ thành công').numFmt, excelFormats.percent);
    }
    if (role === 'administrator') {
      assert.equal(find(summary, 'Thanh toán đã nhận').value, 4289000);
      assert.equal(find(summary, 'Thanh toán đã nhận').numFmt, excelFormats.money);
      assert.equal(find(summary, 'Thời gian xử lý AI').value, 82.5);
      assert.equal(find(summary, 'Thời gian xử lý AI').numFmt, excelFormats.duration);
    } else if (role === 'manager') {
      // Managers follow payments too, but not AI processing time.
      assert.equal(find(summary, 'Thanh toán đã nhận').value, 3780000);
      assert.equal(find(summary, 'Thanh toán đã nhận').numFmt, excelFormats.money);
      assert.equal(find(summary, 'Giao dịch thành công').value, 31);
      assert.ok(!text(book).includes('Thời gian xử lý AI'));
    } else assert.ok(!text(book).includes('Thanh toán đã nhận'));
  }
  assert.throws(() => insightExcel(dashboardInsightsFixture('staff')), /không có quyền/);
});

test('zero remains numeric, missing values are explicit, and untrusted labels never become formulas or hyperlinks', async () => {
  const data = dashboardInsightsFixture('expert', 'month', true);
  data.distribution = [{ key: 'hostile', label: '=HYPERLINK("https://example.invalid","Mở")', value: 0 }];
  const book = await reopen(insightExcel(data));
  assert.equal(find(book.getWorksheet('Tổng quan'), 'Đã duyệt').value, 0);
  assert.equal(find(book.getWorksheet('Tổng quan'), 'Thời gian xác minh').value, 'Chưa có dữ liệu');
  const label = book.getWorksheet('Chi tiết').getCell('A7');
  assert.equal(label.value, data.distribution[0].label);
  assert.equal(label.type, ExcelJS.ValueType.String);
  assert.equal(label.formula, undefined);
  assert.equal(label.hyperlink, undefined);
  book.eachSheet(sheet => sheet.eachRow(row => row.eachCell(cell => assert.notEqual(cell.type, ExcelJS.ValueType.Formula))));
});

test('operational export includes exact comparisons, numeric point differences and grouped series; Owner excludes financial fields', async () => {
  const report = calendarReportFixture(new URLSearchParams('period=month&anchor=2026-10-01&comparison=year&granularity=week'));
  report.comparison.changes.success = { current: 75, previous: 50, difference: 25, changePercent: 50, unit: 'percentage_points', status: 'comparable' };
  report.comparison.changes.duration = { current: 45000, previous: 105000, difference: -60000, changePercent: -60000 / 105000 * 100, unit: 'percent', status: 'comparable' };
  const book = await reopen(reportExcel(report));
  const details = book.getWorksheet('Chi tiết');
  assert.equal(find(details, 'Tỷ lệ thành công').value, 0.75);
  assert.equal(find(details, 'Tỷ lệ thành công', 3).value, 0.5);
  assert.equal(find(details, 'Tỷ lệ thành công', 4).value, 25);
  assert.equal(find(details, 'Tỷ lệ thành công', 4).numFmt, excelFormats.points);
  assert.equal(find(details, 'Tỷ lệ thành công', 5).value, 0.5);
  assert.equal(find(details, 'Thời gian xử lý trung bình', 4).value, -60);
  const trend = book.getWorksheet('Xu hướng');
  const buckets = report.trend.buckets.length;
  assert.equal(trend.getRow(5).getCell(1).value, 'Tuần bắt đầu');
  assert.ok(!text(book).includes('Tiền nhận (VND)'));
  assert.ok(!text(book).includes('Thanh toán đã nhận'));
  assert.equal(trend.getRow(6).getCell(1).value.toISOString().slice(0, 10), report.trend.buckets[0].current.date);
  // Current period first, then the comparison period in its own table with the same buckets.
  const previousHeader = 5 + buckets + 4;
  assert.match(trend.getRow(previousHeader - 1).getCell(1).value, /^Kỳ so sánh/);
  assert.equal(trend.getRow(previousHeader + 1).getCell(1).value.toISOString().slice(0, 10), report.trend.buckets[0].previous.date);
  assert.equal(trend.getRow(previousHeader + buckets).getCell(2).value, report.trend.buckets.at(-1).previous.uploads);
  assert.ok(!text(book).includes('Tỷ lệ hợp đồng có vi phạm'));
  assert.ok(!text(book).includes('Kết quả rà soát'));
  report.role = 'owner';
  report.payments = null;
  const owner = await reopen(reportExcel(report));
  assert.ok(!text(owner).includes('Thanh toán đã nhận'));
  assert.ok(!text(owner).includes('Tiền nhận (VND)'));
  assert.ok(text(owner).includes('Tỷ lệ hợp đồng có vi phạm'));
  assert.ok(text(owner).includes('Kết quả rà soát'));
  assert.ok(!text(owner).includes('Không gian\n'));
});

test('empty exports stay valid and use explicit missing data rather than numeric zero for unknown durations', async () => {
  const report = calendarReportFixture(new URLSearchParams('period=month&comparison=none'), true);
  report.usage = [];
  const book = await reopen(reportExcel(report));
  assert.equal(find(book.getWorksheet('Tổng quan'), 'Hợp đồng tải lên').value, 0);
  assert.equal(find(book.getWorksheet('Tổng quan'), 'Thời gian xử lý trung bình').value, 'Chưa có dữ liệu');
  assert.ok(text(book).includes('Chưa có dữ liệu'));
});

test('export workflow locks duplicate clicks, releases on failure, supports retry and ignores unavailable data', async () => {
  const state = []; let cursor = 0, calls = 0, rejectFirst;
  let fail = true;
  const first = new Promise((_, reject) => { rejectFirst = reject; });
  const react = { useRef: value => ({ current: value }), useState: initial => { const index = cursor++; state[index] = initial; return [initial, value => { state[index] = value; }]; } };
  const exporter = { downloadExcelReport: () => { calls++; return fail ? first : Promise.resolve(); } };
  const { useExcelExport } = load('hooks/reports/use-excel-export.ts', { react, '@/lib/reports/excel-export': exporter });
  const hook = useExcelExport({ kind: 'insights', data: dashboardInsightsFixture() }, true);
  const a = hook.download(); const b = hook.download();
  await Promise.resolve(); await Promise.resolve();
  assert.equal(calls, 1);
  rejectFirst(new Error('write failed')); await Promise.all([a, b]);
  assert.equal(state[0], false); assert.match(state[1], /Không thể xuất Excel/);
  fail = false; await hook.download();
  assert.equal(calls, 2); assert.equal(state[1], null);
  await useExcelExport(null, false).download(); assert.equal(calls, 2);
});

test('exports carry native Excel charts that read the report cells', async () => {
  const report = calendarReportFixture(new URLSearchParams('period=month&anchor=2026-10-01&comparison=previous&granularity=day'));
  const book = reportExcel(report);
  const { files, read, charts } = await chartParts(book);
  // Overview: trend, outcomes, AI usage, current vs previous uploads, AI cost. Details: workspaces.
  assert.equal(charts.length, 5);
  assert.ok(files.includes('xl/drawings/drawing1.xml') && files.includes('xl/drawings/drawing2.xml'));
  const types = await read('[Content_Types].xml');
  assert.equal((types.match(/drawingml\.chart\+xml/g) ?? []).length, 5);
  const overview = await read('xl/worksheets/sheet1.xml');
  assert.match(overview, /<drawing r:id="rId\d+"\/><tableParts/);
  assert.match(charts[0], /<c:lineChart>/);
  assert.match(charts[0], /<c:f>'Xu hướng'!\$B\$6:\$B\$\d+<\/c:f>/);
  assert.match(charts[1], /<c:doughnutChart>/);
  assert.match(charts[1], /<c:f>'Tổng quan'!\$B\$15:\$B\$17<\/c:f>/);
  assert.ok(charts.some(xml => xml.includes('Kỳ so sánh')));
  assert.ok(charts.every(xml => !xml.includes('Tiền nhận')));
  const reopened = new ExcelJS.Workbook();
  await reopened.xlsx.load(await excelWorkbookBytes(book));
  assert.equal(find(reopened.getWorksheet('Tổng quan'), 'Hợp đồng tải lên').value, 2);

  report.role = 'owner'; report.payments = null; report.comparison = { ...report.comparison, period: null };
  const owner = await chartParts(reportExcel(report));
  assert.ok(owner.charts.every(xml => !xml.includes('Tiền nhận') && !xml.includes('Kỳ so sánh')));
  assert.ok(owner.charts.some(xml => xml.includes('Kết quả rà soát hợp đồng')));

  for (const role of ['administrator', 'owner', 'expert', 'manager', 'user']) {
    const insight = await chartParts(insightExcel(dashboardInsightsFixture(role)));
    assert.ok(insight.charts.length >= 1, role);
    assert.ok(insight.charts.every(xml => xml.startsWith('<?xml') && xml.includes('</c:chartSpace>')));
  }
  const hostile = dashboardInsightsFixture('expert');
  hostile.distribution = [{ key: 'x', label: '<b>&"x"', value: 1 }];
  const escaped = await chartParts(insightExcel(hostile));
  assert.ok(escaped.charts.some(xml => xml.includes('&lt;b&gt;&amp;&quot;x&quot;')));
});

test('a system-wide Administrator export adds the estimated AI cost: key figure, trend column, chart and per-feature table', async () => {
  const report = calendarReportFixture(new URLSearchParams('period=month&anchor=2026-10-01&comparison=previous&granularity=week'));
  report.aiCost = {
    calls: 12, inputTokens: 5000, outputTokens: 800, costVnd: 45_000, model: 'gemini-test', usdVndRate: 26_000,
    features: [
      { feature: 'analysis', calls: 10, inputTokens: 4000, outputTokens: 700, costVnd: 40_000, units: 4, costPerUnitVnd: 10_000 },
      { feature: 'content', calls: 2, inputTokens: 1000, outputTokens: 100, costVnd: 5_000, units: null, costPerUnitVnd: null },
    ],
  };
  report.comparison.changes.aiCost = { current: 45_000, previous: 30_000, difference: 15_000, changePercent: 50, unit: 'percent', status: 'comparable' };
  for (const bucket of report.trend.buckets) {
    if (bucket.current) bucket.current.aiCostVnd = 0;
    if (bucket.previous) bucket.previous.aiCostVnd = 0;
  }
  report.trend.buckets.at(-1).current.aiCostVnd = 45_000;

  const built = reportExcel(report);
  const { charts } = await chartParts(built);
  assert.ok(charts.some(xml => xml.includes('Chi phí AI ước tính theo')));
  const book = await reopen(reportExcel(report));
  const summary = book.getWorksheet('Tổng quan');
  assert.equal(find(summary, 'Chi phí AI ước tính').value, 45_000);
  assert.equal(find(summary, 'Chi phí AI ước tính').numFmt, excelFormats.money);
  const trend = book.getWorksheet('Xu hướng');
  const header = trend.getRow(5);
  let column = 0;
  header.eachCell((cell, index) => { if (cell.value === 'Chi phí AI (VND)') column = index; });
  assert.ok(column > 0);
  assert.equal(trend.getRow(5 + report.trend.buckets.length).getCell(column).value, 45_000);
  const details = book.getWorksheet('Chi tiết');
  assert.equal(find(details, 'Rà soát hợp đồng', 5).value, 40_000);
  assert.equal(find(details, 'Rà soát hợp đồng', 6).value, 10_000);
  assert.equal(find(details, 'Chi phí AI ước tính', 4).value, 15_000);
  // A rise in cost is shown as bad news.
  assert.equal(find(details, 'Chi phí AI ước tính', 4).font.color.argb, 'FFB91C1C');

  report.role = 'owner';
  const owner = await reopen(reportExcel(report));
  assert.ok(!text(owner).includes('Chi phí AI'));
});
