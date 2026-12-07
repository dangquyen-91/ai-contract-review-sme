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
  vm.runInNewContext(source, { exports, URL, URLSearchParams, AbortSignal, TextEncoder, require: (name) => {
    if (!(name in dependencies)) throw new Error(`Missing module ${name}`);
    return dependencies[name];
  }, ...globals });
  return exports;
}

const origin = load('../lib/api/request-origin.ts');
function proxy(role) {
  const calls = [];
  const route = load('../app/api/manager/plan-catalog/[[...path]]/route.ts', {
    'next/server': { NextResponse },
    '@/lib/auth/api-session': { getApiSession: async () => ({ user: { role }, accessToken: 'token' }) },
    '@/lib/api/request-origin': origin,
  }, {
    process: { env: { API_BASE_URL: 'http://backend.test' } },
    fetch: async (url, options) => { calls.push({ url, options }); return Response.json({ success: true, data: {} }); },
  });
  return { calls, route };
}
const context = (path) => ({ params: Promise.resolve({ path }) });
const request = (path, method = 'GET', body, sameOrigin = true) => new NextRequest(`http://localhost/api/manager/plan-catalog${path}`, {
  method,
  headers: { host: 'localhost', ...(sameOrigin ? { origin: 'http://localhost' } : { origin: 'http://evil.test' }), 'content-type': 'application/json' },
  body,
});

test('only a Manager reaches the plan catalog', async () => {
  for (const role of ['administrator', 'owner', 'staff', 'expert', 'user']) {
    const { route, calls } = proxy(role);
    assert.equal((await route.GET(request(''), context(undefined))).status, 403);
    assert.equal(calls.length, 0);
  }
});

test('the catalog is listed, edited, extended, put on or off sale and its trial edited through the known paths, uncached, with the Manager session', async () => {
  const { route, calls } = proxy('manager');
  const listed = await route.GET(request(''), context(undefined));
  assert.equal(listed.status, 200);
  assert.equal(listed.headers.get('cache-control'), 'private, no-store');
  const body = JSON.stringify({ updatedAt: '2026-11-30T00:00:00.000Z', price: 129000 });
  assert.equal((await route.PATCH(request('/plans/personal_pro', 'PATCH', body), context(['plans', 'personal_pro']))).status, 200);
  assert.equal((await route.PATCH(request('/top-up-packs/personal_chat_100', 'PATCH', body), context(['top-up-packs', 'personal_chat_100']))).status, 200);
  const plan = JSON.stringify({ code: 'business_enterprise', name: 'Doanh nghiệp Lớn', audience: 'business', price: 2499000 });
  assert.equal((await route.POST(request('/plans', 'POST', plan), context(['plans']))).status, 200);
  const status = JSON.stringify({ updatedAt: '2026-11-30T00:00:00.000Z', isActive: false });
  assert.equal((await route.PATCH(request('/plans/business_pro/status', 'PATCH', status), context(['plans', 'business_pro', 'status']))).status, 200);
  const trial = JSON.stringify({ updatedAt: '2026-11-30T00:00:00.000Z', durationDays: 14 });
  assert.equal((await route.PATCH(request('/trial', 'PATCH', trial), context(['trial']))).status, 200);
  assert.deepEqual(calls.map((call) => [call.options.method, call.url]), [
    ['GET', 'http://backend.test/api/v1/plan-catalog'],
    ['PATCH', 'http://backend.test/api/v1/plan-catalog/plans/personal_pro'],
    ['PATCH', 'http://backend.test/api/v1/plan-catalog/top-up-packs/personal_chat_100'],
    ['POST', 'http://backend.test/api/v1/plan-catalog/plans'],
    ['PATCH', 'http://backend.test/api/v1/plan-catalog/plans/business_pro/status'],
    ['PATCH', 'http://backend.test/api/v1/plan-catalog/trial'],
  ]);
  assert.equal(calls[3].options.body, plan);
  assert.equal(calls[1].options.body, body);
  assert.equal(calls[1].options.headers.Authorization, 'Bearer token');
});

test('unknown paths, other methods and cross-site edits never reach the backend', async () => {
  const { route, calls } = proxy('manager');
  const body = JSON.stringify({ price: 1 });
  assert.equal((await route.PATCH(request('', 'PATCH', body), context(undefined))).status, 404);
  assert.equal((await route.GET(request('/plans/personal_pro'), context(['plans', 'personal_pro']))).status, 404);
  assert.equal((await route.PATCH(request('/payments/1', 'PATCH', body), context(['payments', '1']))).status, 404);
  assert.equal((await route.PATCH(request('/plans/../users', 'PATCH', body), context(['plans', '..', 'users']))).status, 404);
  assert.equal((await route.PATCH(request('/plans/personal_pro', 'PATCH', body, false), context(['plans', 'personal_pro']))).status, 403);
  // A plan is only added at /plans, and only a plan (not a top-up pack) can go off sale.
  assert.equal((await route.POST(request('/plans/personal_pro', 'POST', body), context(['plans', 'personal_pro']))).status, 404);
  assert.equal((await route.POST(request('/top-up-packs', 'POST', body), context(['top-up-packs']))).status, 404);
  assert.equal((await route.PATCH(request('/top-up-packs/personal_chat_100/status', 'PATCH', body), context(['top-up-packs', 'personal_chat_100', 'status']))).status, 404);
  assert.equal((await route.PATCH(request('/plans/Business/status', 'PATCH', body), context(['plans', 'Business', 'status']))).status, 404);
  assert.equal((await route.POST(request('/plans', 'POST', body, false), context(['plans']))).status, 403);
  // The trial is only edited, never added, listed alone or put on sale.
  assert.equal((await route.POST(request('/trial', 'POST', body), context(['trial']))).status, 404);
  assert.equal((await route.GET(request('/trial'), context(['trial']))).status, 404);
  assert.equal((await route.PATCH(request('/trial/status', 'PATCH', body), context(['trial', 'status']))).status, 404);
  assert.equal(calls.length, 0);
});

test('plan edits read in the audit log as plan fields, with prices in đồng', () => {
  const audit = load('../lib/admin/audit-labels.ts', { '@/config/dashboard-roles': load('../config/dashboard-roles.ts') });
  const rows = (changes, action) => [...audit.describeAuditChanges(changes, action)].map((row) => `${row.label}: ${row.value}`);
  assert.deepEqual(rows({ name: { from: 'Personal Pro', to: 'Cá nhân Pro' }, price: { from: 99000, to: 129000 }, chatLimit: { from: 200, to: 300 } }, 'plan.update'),
    ['Tên gói: Personal Pro → Cá nhân Pro', 'Giá: 99.000 ₫ → 129.000 ₫', 'Lượt chat: 200 → 300']);
  assert.deepEqual(rows({ units: { from: 100, to: 120 } }, 'plan.update_top_up'), ['Số lượt: 100 → 120']);
  assert.deepEqual(rows({ name: { from: 'A', to: 'B' } }, 'user.update'), ['Họ tên: A → B']);
  assert.equal(audit.auditActionLabel('plan.update'), 'Sửa gói dịch vụ');
  assert.equal(audit.auditActionLabel('plan.create'), 'Thêm gói dịch vụ');
  assert.equal(audit.auditActionLabel('plan.deactivate'), 'Ngừng bán gói dịch vụ');
  assert.deepEqual(rows({ isActive: { from: true, to: false } }, 'plan.deactivate'), ['Trạng thái bán: Đang bán → Ngừng bán']);
  assert.deepEqual(rows({ audience: { from: null, to: 'business' }, expertSupport: { from: null, to: true } }, 'plan.create'),
    ['Loại tài khoản: — → Doanh nghiệp', 'Chuyên gia xác minh: — → Có']);
  // Outside plans, isActive still describes an account.
  assert.deepEqual(rows({ isActive: { from: true, to: false } }, 'user.update').map((row) => row.split(': ')[1]), ['Đang hoạt động → Đã khóa']);
  assert.equal(audit.auditTargetTypeLabel('top_up_pack'), 'Gói mua thêm lượt');
});

test('plan cards list expert verification only for plans that include it', () => {
  const plans = load('../lib/subscription/subscription-plans.ts');
  const base = { audience: 'personal', price: 0, currency: 'VND', analysisLimit: 3, draftingLimit: 3, chatLimit: 10, memberLimit: 1 };
  const free = plans.describePlan({ ...base, code: 'personal_free', name: 'Free', expertSupport: false });
  const pro = plans.describePlan({ ...base, code: 'personal_pro', name: 'Pro', price: 99000, expertSupport: true });
  const business = plans.describePlan({ ...base, code: 'business_starter', name: 'Starter', audience: 'business', price: 499000, memberLimit: 5, expertSupport: true });
  assert.equal(free.features.includes(plans.EXPERT_SUPPORT_FEATURE), false);
  assert.equal(pro.features.at(-1), plans.EXPERT_SUPPORT_FEATURE);
  assert.equal(business.features.at(-1), plans.EXPERT_SUPPORT_FEATURE);
  // Beyond units, each kind of account has its own contracts; only businesses work as a team.
  assert.ok(pro.features.includes('Hợp đồng bảo hiểm nhân thọ, mua bán nhà ở, lao động (phía người lao động)'));
  assert.equal(pro.features.some((text) => text.includes('Mời Staff')), false);
  assert.ok(business.features.includes('Mời Staff, phân quyền Owner – Staff, báo cáo tổ chức'));
  assert.equal(business.featureKinds.length, business.features.length);
});
