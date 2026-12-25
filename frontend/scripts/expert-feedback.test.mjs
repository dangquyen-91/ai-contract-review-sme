import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as React from 'react';
import * as jsx from 'react/jsx-runtime';
import * as icons from 'lucide-react';
import { JSDOM } from 'jsdom';
import { NextRequest, NextResponse } from 'next/server.js';
import { withBackendHelper } from './fixtures/inline-backend.mjs';

function load(file, dependencies = {}, globals = {}) {
  const exports = {};
  const source = withBackendHelper(ts.transpileModule(fs.readFileSync(new URL(file, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText);
  vm.runInNewContext(source, { exports, URLSearchParams, AbortSignal, Date, Number, require: name => {
    if (name in dependencies) return dependencies[name];
    if (name === 'react') return React;
    if (name === 'react/jsx-runtime') return jsx;
    if (name === 'lucide-react') return icons;
    throw new Error(`Missing dependency ${name}`);
  }, ...globals });
  return exports;
}
const helpers = load('../lib/expert-consultation/feedback.ts');
const id = 'a'.repeat(24);

test('low ratings need a reason and comments are limited', () => {
  assert.equal(helpers.feedbackProblem(0, ''), 'Vui lòng chọn số sao.');
  for (const rating of [1, 2]) assert.match(helpers.feedbackProblem(rating, '   '), /lý do/);
  assert.equal(helpers.feedbackProblem(2, 'Trả lời chậm'), '');
  assert.equal(helpers.feedbackProblem(3, ''), '');
  assert.match(helpers.feedbackProblem(5, 'a'.repeat(1001)), /1\.000/);
  assert.match(helpers.feedbackProblem(5, 'enc:v1:x'), /enc:v1:/);
});

test('the average reads with one decimal, or a dash without ratings', () => {
  assert.equal(helpers.formatAverageRating(4.56), '4,6');
  assert.equal(helpers.formatAverageRating(5), '5,0');
  assert.equal(helpers.formatAverageRating(null), '—');
});

function proxies(role) {
  const calls = [];
  const state = { origin: true };
  const proxy = load('../lib/api/expert-feedback-proxy.ts', {
    'next/server': { NextResponse },
    '@/lib/auth/api-session': { getApiSession: async () => ({ user: { role }, accessToken: 'token' }) },
    '@/lib/api/request-origin': { isSameOriginRequest: () => state.origin },
  }, {
    process: { env: { API_BASE_URL: 'http://backend.test' } },
    fetch: async (url, options) => { calls.push({ url: String(url), options }); return Response.json({ success: true, data: [] }); },
  });
  return { proxy, calls, state };
}
const get = (query = '') => new NextRequest(`http://localhost/api/x${query}`);
const put = () => new NextRequest('http://localhost/api/x', { method: 'PUT', body: '{"attempt":1,"rating":5}' });

test('each feedback proxy accepts only its own role', async () => {
  const allowed = { request: ['owner', 'staff', 'user'], own: ['expert'], ratings: ['manager'], managed: ['manager'] };
  for (const role of ['owner', 'staff', 'user', 'expert', 'manager', 'administrator']) {
    const { proxy, calls } = proxies(role);
    const statuses = {
      request: (await proxy.proxyRequestFeedback(get(), id, 'GET')).status,
      own: (await proxy.proxyOwnFeedback(get())).status,
      ratings: (await proxy.proxyExpertRatings(get())).status,
      managed: (await proxy.proxyManagedFeedback(get())).status,
    };
    for (const [name, status] of Object.entries(statuses)) assert.equal(status, allowed[name].includes(role) ? 200 : 403, `${role} ${name}`);
    assert.equal(calls.length, Object.values(statuses).filter(status => status === 200).length);
  }
});

test('the proxies forward known filters only and protect the write', async () => {
  const manager = proxies('manager');
  await manager.proxy.proxyManagedFeedback(get(`?period=month&rating=low&expertId=${id}&secret=1`));
  assert.match(manager.calls[0].url, /\/expert-feedback\?period=month&expertId=a{24}&rating=low$/);
  assert.equal(manager.calls[0].options.headers.Authorization, 'Bearer token');

  const requester = proxies('user');
  assert.equal((await requester.proxy.proxyRequestFeedback(get(), 'bad', 'GET')).status, 400);
  requester.state.origin = false;
  assert.equal((await requester.proxy.proxyRequestFeedback(put(), id, 'PUT')).status, 403);
  assert.equal(requester.calls.length, 0);
  requester.state.origin = true;
  assert.equal((await requester.proxy.proxyRequestFeedback(put(), id, 'PUT')).status, 200);
  assert.equal(requester.calls[0].options.body, '{"attempt":1,"rating":5}');
});

test('the panel sends a rating, shows it, and is read-only after the edit window', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost' });
  const globals = ['window', 'document', 'HTMLElement', 'Node', 'IS_REACT_ACT_ENVIRONMENT'];
  const old = globals.map(key => Object.getOwnPropertyDescriptor(globalThis, key));
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, IS_REACT_ACT_ENVIRONMENT: true });
  const query = await import('@tanstack/react-query');
  const { createRoot } = await import('react-dom/client');
  let state = { attempt: 1, canRate: true, editableUntil: null, feedback: null };
  const saved = [];
  const hooks = load('../hooks/expert-consultation/use-expert-feedback.ts', {
    '@tanstack/react-query': query,
    '@/lib/api/expert-feedback': { expertFeedbackApi: {
      get: async () => state,
      save: async (reviewId, input) => {
        saved.push({ reviewId, ...input });
        state = { attempt: 1, canRate: true, editableUntil: '2027-01-01T00:00:00Z', feedback: { id: 'f', attempt: 1, rating: input.rating, comment: input.comment ?? null, result: 'approved' } };
        return state;
      },
    } },
    '@/lib/query-keys/expert-feedback': load('../lib/query-keys/expert-feedback.ts'),
  });
  const { ExpertRatingPanel } = load('../components/expert-consultation/expert-rating-panel.tsx', {
    '@/components/ui/button': { Button: ({ children, type = 'button', onClick, disabled }) => jsx.jsx('button', { type, onClick, disabled, children }) },
    '@/hooks/expert-consultation/use-expert-feedback': hooks,
    '@/lib/expert-consultation/feedback': helpers,
    '@/lib/format/date-time': load('../lib/format/date-time.ts'),
    './rating-stars': load('../components/expert-consultation/rating-stars.tsx'),
  });
  // gcTime 0: a pending cache timer would keep the test process alive.
  const client = new query.QueryClient({ defaultOptions: { queries: { gcTime: 0 }, mutations: { gcTime: 0 } } });
  const root = createRoot(document.getElementById('root'));
  const flush = () => React.act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
  const click = async element => { await React.act(async () => element.click()); await flush(); };
  const button = label => [...document.querySelectorAll('button')].find(item => item.textContent === label);
  const text = () => document.body.textContent;
  try {
    await React.act(async () => root.render(jsx.jsx(query.QueryClientProvider, { client, children: jsx.jsx(ExpertRatingPanel, { reviewId: 'r', attempt: 1 }) })));
    await flush();
    await click(button('Gửi đánh giá'));
    assert.match(text(), /Vui lòng chọn số sao/);
    await click(document.querySelector('input[value="2"]'));
    await click(button('Gửi đánh giá'));
    assert.match(text(), /Vui lòng cho biết lý do/);
    assert.equal(saved.length, 0);
    await click(document.querySelector('input[value="4"]'));
    await click(button('Gửi đánh giá'));
    assert.deepEqual(JSON.parse(JSON.stringify(saved)), [{ reviewId: 'r', attempt: 1, rating: 4 }]);
    assert.match(text(), /Bạn đã đánh giá 4 sao/);
    await click(button('Sửa'));
    assert.equal(document.querySelector('input[value="4"]').checked, true);
    assert.ok(button('Lưu thay đổi'));
    await click(button('Hủy'));
    state = { ...state, canRate: false };
    await React.act(async () => { await client.invalidateQueries(); }); await flush();
    assert.equal(button('Sửa'), undefined);
    assert.match(text(), /Đã hết thời gian sửa/);
  } finally {
    await React.act(async () => root.unmount());
    client.clear(); dom.window.close();
    globals.forEach((key, index) => old[index] ? Object.defineProperty(globalThis, key, old[index]) : delete globalThis[key]);
  }
});
