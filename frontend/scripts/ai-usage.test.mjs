import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { NextRequest, NextResponse } from 'next/server.js';
import { withBackendHelper } from './fixtures/inline-backend.mjs';

function load(file, dependencies = {}, globals = {}) {
  const exports = {};
  const source = withBackendHelper(ts.transpileModule(fs.readFileSync(new URL(file, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText);
  vm.runInNewContext(source, { exports, URL, URLSearchParams, AbortSignal, require: (name) => {
    if (!(name in dependencies)) throw new Error(`Missing module ${name}`);
    return dependencies[name];
  }, ...globals });
  return exports;
}
const labels = load('../lib/admin/ai-usage-labels.ts');
const report = (changes = {}) => ({
  key: { configured: true, state: 'ok', last4: '1234' }, budget: { amountVnd: null, usedPercent: null, level: 'none' }, otherKeysFailing: [], unpricedModels: [], ...changes,
});
const titles = (changes) => [...labels.aiUsageAlerts(report(changes))].map((alert) => `${alert.tone}: ${alert.title}`);

test('a healthy key within budget raises no alert', () => {
  assert.deepEqual(titles(), []);
  assert.deepEqual(titles({ key: { configured: true, state: null }, budget: { amountVnd: 1, usedPercent: 79, level: 'ok' } }), []);
});

test('key and budget problems are raised, the key first', () => {
  assert.deepEqual(titles({ key: { configured: false } }), ['danger: Máy chủ chưa có khóa Gemini']);
  assert.deepEqual(titles({ key: { configured: true, state: 'invalid' }, budget: { usedPercent: 120, level: 'exceeded' } }), ['danger: Khóa Gemini không dùng được', 'danger: Chi phí AI đã vượt ngân sách tháng']);
  assert.deepEqual(titles({ key: { configured: true, state: 'limited' }, budget: { usedPercent: 85, level: 'warning' } }), ['warning: Khóa Gemini đang bị giới hạn', 'warning: Chi phí AI sắp chạm ngân sách tháng']);
  assert.deepEqual(titles({ otherKeysFailing: [{ last4: 'zzzz', state: 'invalid' }], unpricedModels: ['m'] }), ['warning: Một máy chủ khác dùng khóa …zzzz đang lỗi', 'warning: Có mô hình chưa có đơn giá']);
});

test('a typed budget accepts Vietnamese grouping, an empty box clears it, and anything else is refused', () => {
  assert.equal(labels.parseBudget('500.000'), 500000);
  assert.equal(labels.parseBudget(' 500 000 ₫'), 500000);
  assert.equal(labels.parseBudget('  '), null);
  for (const text of ['-5', '999', '1,5', 'abc', '1.000.000.001']) assert.equal(labels.parseBudget(text), undefined, text);
});

function proxy(role) {
  const calls = [];
  const helper = load('../lib/api/admin-operations-proxy.ts', {
    'next/server': { NextResponse },
    '@/lib/auth/api-session': { getApiSession: async () => ({ user: { role }, accessToken: 'token' }) },
  }, {
    process: { env: { API_BASE_URL: 'http://backend.test' } },
    fetch: async (url, options) => { calls.push({ url, options }); return Response.json({ success: true, data: {} }); },
  });
  const route = (file) => load(file, { '@/lib/api/admin-operations-proxy': helper });
  return { calls, report: route('../app/api/admin/ai-usage/route.ts'), budget: route('../app/api/admin/ai-usage/budget/route.ts'), check: route('../app/api/admin/ai-usage/key-check/route.ts') };
}
const request = (path, method = 'GET', body) => new NextRequest(`http://localhost/api${path}`, { method, body });

test('only an Administrator reaches the AI cost, budget and key check', async () => {
  for (const role of ['manager', 'owner', 'user']) {
    const context = proxy(role);
    assert.equal((await context.report.GET(request('/admin/ai-usage'))).status, 403);
    assert.equal((await context.budget.PUT(request('/admin/ai-usage/budget', 'PUT', '{}'))).status, 403);
    assert.equal((await context.check.POST(request('/admin/ai-usage/key-check', 'POST'))).status, 403);
    assert.equal(context.calls.length, 0);
  }
});

test('the budget is forwarded as JSON, and a malformed body stops before the backend', async () => {
  const context = proxy('administrator');
  assert.equal((await context.budget.PUT(request('/admin/ai-usage/budget', 'PUT', '{"monthlyBudgetVnd":500000}'))).status, 200);
  assert.ok(context.calls[0].url.endsWith('/ai-usage/budget'));
  assert.equal(context.calls[0].options.method, 'PUT');
  assert.equal(context.calls[0].options.body, '{"monthlyBudgetVnd":500000}');
  assert.equal(context.calls[0].options.headers['Content-Type'], 'application/json');
  assert.equal((await context.budget.PUT(request('/admin/ai-usage/budget', 'PUT', '{'))).status, 400);
  assert.equal(context.calls.length, 1);
});
