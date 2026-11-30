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
  vm.runInNewContext(source, { exports, URL, URLSearchParams, AbortSignal, TextEncoder, Number, require: (name) => {
    if (!(name in dependencies)) throw new Error(`Missing module ${name}`);
    return dependencies[name];
  }, ...globals });
  return exports;
}

const origin = load('../lib/api/request-origin.ts');
const orgId = 'a'.repeat(24);

/** Loads a route with a signed-in user of `role` and a backend that records every call. */
function withBackend(role) {
  const calls = [];
  const session = { '@/lib/auth/api-session': { getApiSession: async () => ({ user: { role }, accessToken: 'token' }) } };
  const globals = {
    process: { env: { API_BASE_URL: 'http://backend.test' } },
    fetch: async (url, options) => { calls.push({ url, method: options.method ?? 'GET', body: options.body, auth: options.headers.Authorization }); return Response.json({ success: true, data: {} }); },
  };
  const deps = { 'next/server': { NextResponse }, '@/lib/api/request-origin': origin, ...session };
  const paymentProxy = load('../lib/api/payment-proxy.ts', deps, globals);
  return {
    calls,
    payment: load('../app/api/organizations/[id]/payments/[orderCode]/[action]/route.ts', { ...deps, '@/lib/api/payment-proxy': paymentProxy }, globals),
    invoice: load('../app/api/manager/payments/[orderCode]/invoice/route.ts', deps, globals),
    activity: load('../app/api/organizations/[id]/activity/route.ts', deps, globals),
  };
}
const request = (url, method = 'GET', body, sameOrigin = true) => new NextRequest(`http://localhost${url}`, {
  method,
  headers: { host: 'localhost', origin: sameOrigin ? 'http://localhost' : 'http://evil.test', 'content-type': 'application/json' },
  body,
});
const params = (value) => ({ params: Promise.resolve(value) });

test('the receipt of an order is read through the payment proxy; other read actions are unknown', async () => {
  const { payment, calls } = withBackend('owner');
  const at = `/api/organizations/${orgId}/payments/42`;
  assert.equal((await payment.GET(request(`${at}/receipt`), params({ id: orgId, orderCode: '42', action: 'receipt' }))).status, 200);
  assert.equal((await payment.GET(request(`${at}/sync`), params({ id: orgId, orderCode: '42', action: 'sync' }))).status, 404);
  assert.equal((await payment.POST(request(`${at}/receipt`, 'POST', '{}'), params({ id: orgId, orderCode: '42', action: 'receipt' }))).status, 404);
  assert.deepEqual(calls.map((call) => [call.method, call.url]), [['GET', `http://backend.test/api/v1/organizations/${orgId}/payments/42/receipt`]]);
});

test('an invoice request forwards the email from this site only', async () => {
  const { payment, calls } = withBackend('owner');
  const at = `/api/organizations/${orgId}/payments/42/invoice-request`;
  const body = JSON.stringify({ email: 'ketoan@congty.vn' });
  const context = params({ id: orgId, orderCode: '42', action: 'invoice-request' });
  assert.equal((await payment.POST(request(at, 'POST', body, false), context)).status, 403);
  assert.equal(calls.length, 0);
  assert.equal((await payment.POST(request(at, 'POST', body), context)).status, 200);
  assert.deepEqual(calls.map((call) => [call.method, call.url, call.body, call.auth]), [
    ['POST', `http://backend.test/api/v1/organizations/${orgId}/payments/42/invoice-request`, body, 'Bearer token'],
  ]);
});

test('only a Manager records an issued invoice, for a valid order and from this site', async () => {
  const body = JSON.stringify({ invoiceNumber: '0000123' });
  const at = '/api/manager/payments/42/invoice';
  for (const role of ['owner', 'staff', 'administrator', 'user']) {
    const { invoice, calls } = withBackend(role);
    assert.equal((await invoice.PATCH(request(at, 'PATCH', body), params({ orderCode: '42' }))).status, 403);
    assert.equal(calls.length, 0);
  }
  const { invoice, calls } = withBackend('manager');
  assert.equal((await invoice.PATCH(request(at, 'PATCH', body, false), params({ orderCode: '42' }))).status, 403);
  assert.equal((await invoice.PATCH(request('/api/manager/payments/0/invoice', 'PATCH', body), params({ orderCode: '0' }))).status, 400);
  assert.equal(calls.length, 0);
  assert.equal((await invoice.PATCH(request(at, 'PATCH', body), params({ orderCode: '42' }))).status, 200);
  assert.deepEqual(calls.map((call) => [call.method, call.url, call.body]), [['PATCH', 'http://backend.test/api/v1/manager/payments/42/invoice', body]]);
});

test('only the Owner reads the organization activity, with the known filters only', async () => {
  for (const role of ['staff', 'manager', 'administrator', 'user']) {
    const { activity, calls } = withBackend(role);
    assert.equal((await activity.GET(request(`/api/organizations/${orgId}/activity`), params({ id: orgId }))).status, 403);
    assert.equal(calls.length, 0);
  }
  const { activity, calls } = withBackend('owner');
  assert.equal((await activity.GET(request('/api/organizations/x/activity'), params({ id: 'x' }))).status, 404);
  const response = await activity.GET(request(`/api/organizations/${orgId}/activity?page=2&group=draft&orgId=other&search=hop`), params({ id: orgId }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(calls.map((call) => call.url), [`http://backend.test/api/v1/organizations/${orgId}/activity?page=2&group=draft&search=hop`]);
});

test('organization activity reads in plain Vietnamese', () => {
  const audit = load('../lib/admin/audit-labels.ts', { '@/config/dashboard-roles': load('../config/dashboard-roles.ts') });
  for (const action of ['contract.upload', 'draft.export', 'review.start', 'verification.request', 'payment.invoice_requested', 'payment.invoice_issued'])
    assert.ok(audit.auditActionLabel(action) && audit.auditActionLabel(action) !== action, action);
});
