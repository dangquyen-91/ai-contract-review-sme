import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
import { NextRequest, NextResponse } from 'next/server.js';
import { withBackendHelper } from './fixtures/inline-backend.mjs';

function load(file, deps = {}, globals = {}) {
  const exports = {};
  const source = withBackendHelper(ts.transpileModule(fs.readFileSync(new URL(file, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText);
  vm.runInNewContext(source, { exports, URL, URLSearchParams, Number, Boolean, Promise, Error, AbortSignal, process: { env: {} },
    require: (name) => { if (!(name in deps)) throw new Error(`Missing module ${name}`); return deps[name]; }, ...globals });
  return exports;
}
const billing = load('../lib/subscription/billing-account.ts');
const classification = load('../lib/contracts/contract-classification.ts');
const planCodes = ['personal_free', 'personal_pro', 'business_starter', 'business_pro'];
const state = load('../lib/subscription/payment-state.ts');
const originCheck = load('../lib/api/request-origin.ts');
const returns = load('../lib/auth/auth-return.ts', { '@/lib/routing/workspace-path': { workspacePath: () => '/dashboard/owner' }, '@/types/subscription': { PLAN_CODE_PATTERN: /^[a-z][a-z0-9_]{2,39}$/ } });
const order = { orderCode: 1234567890123, orgId: 'a'.repeat(24), planCode: 'business_starter', action: 'purchase',
  amount: 499000, currency: 'VND', status: 'pending', checkoutUrl: 'https://pay.payos.vn/web/test',
  qrCode: null, expiresAt: '2026-10-19T10:00:00Z', paidAt: null, fulfilledAt: null, fulfillmentError: null, providerError: null };
const plan = { code: 'business_starter', audience: 'business', price: 499000, memberLimit: 5 };
const current = { status: 'none', plan: null, scheduledDowngrade: null, members: { count: 1 } };
const user = { role: 'owner', orgId: order.orgId, email: 'owner@example.com' };

test('Word page-count failures show a server-processing message rather than blaming document readability', () => {
  for (const version of [{ extractionErrorCode: 'REVIEW_PAGE_COUNT_UNAVAILABLE' }, { extractionError: 'Máy chủ cần LibreOffice' }]) {
    const copy = classification.extractionFailureCopy({ currentVersion: version });
    assert.equal(copy.title, 'Chưa đếm được số trang Word');
    assert.match(copy.message, /PDF/);
    assert.match(copy.message, /chưa bị trừ lượt/);
  }
  assert.equal(classification.extractionFailureCopy({ currentVersion: { extractionError: 'Internal /private/path' } }).title, 'Không đọc được nội dung tệp');
});

test('a paid order is not shown as successfully activated until fulfilledAt exists', () => {
  assert.equal(state.paymentMessage({ ...order, status: 'paid', paidAt: 'now' }).success, false);
  assert.equal(state.paymentMessage({ ...order, status: 'paid', fulfilledAt: 'now' }).success, true);
  assert.equal(state.isUnfinishedPayment({ ...order, status: 'paid', paidAt: 'now' }), true);
  assert.equal(state.isUnfinishedPayment({ ...order, fulfilledAt: 'now' }), false);
});

test('cancelled, expired and partial orders remain distinct from successful payment', () => {
  for (const status of ['cancelled', 'expired', 'failed']) {
    assert.equal(state.paymentMessage({ ...order, status }).success, false);
    assert.equal(state.isUnfinishedPayment({ ...order, status }), false);
  }
  assert.equal(state.isUnfinishedPayment({ ...order, status: 'cancelled', providerError: 'Partial payment received' }), true);
});

test('checkout accepts only the payOS hosted HTTPS origin', () => {
  assert.equal(state.safeCheckoutUrl(order.checkoutUrl), order.checkoutUrl);
  for (const value of ['https://pay.payos.vn.evil.test', 'javascript:alert(1)', 'http://pay.payos.vn', 'https://evil.test', 'https://user@pay.payos.vn', 'https://pay.payos.vn:444', null]) {
    assert.equal(state.safeCheckoutUrl(value), null);
  }
});

test('payment action follows active plan, full-price upgrades and scheduled downgrades', () => {
  assert.equal(state.paymentAction(current, plan), 'purchase');
  const active = { ...current, status: 'active', plan };
  assert.equal(state.paymentAction(active, plan), 'renew');
  assert.equal(state.paymentAction(active, { ...plan, code: 'business_pro', price: 999000 }), 'upgrade');
  assert.equal(state.paymentAction({ ...active, plan: { ...plan, price: 999000 }, scheduledDowngrade: { planCode: plan.code } }, plan), 'renew');
});

test('password, Google and OTP destinations preserve payment context and prioritize invitations', () => {
  const target = '/thanh-toan/ket-qua?orderCode=1234567890123';
  assert.equal(returns.authDestination(user, undefined, target), target);
  assert.equal(returns.authDestination(user, 'a'.repeat(64), target), `/loi-moi?token=${'a'.repeat(64)}`);
  assert.equal(returns.safeAuthReturn('/goi-dich-vu/xac-nhan?plan=business_pro&status=PAID'), '/goi-dich-vu/xac-nhan?plan=business_pro');
  for (const target of ['https://evil.test', '//evil.test', '/\\evil.test', '/thanh-toan/ket-qua?orderCode=1e9', '/goi-dich-vu/xac-nhan?plan=unknown', ['value']]) {
    assert.equal(returns.safeAuthReturn(target), null);
  }
});

function proxy(fetch) {
  let activeRequest;
  const handler = load('../lib/api/payment-proxy.ts', {
    'next/server': { NextRequest, NextResponse }, '@/lib/api/request-origin': originCheck,
    '@/lib/auth/api-session': { getApiSession: async () => activeRequest?.cookies.get('lawscan_access')?.value ? { accessToken: activeRequest.cookies.get('lawscan_access').value } : { error: NextResponse.json({ success: false }, { status: 401 }) } },
  }, { fetch }).proxyPayment;
  return (request, ...args) => { activeRequest = request; return handler(request, ...args); };
}
function req(method, body, headers = {}) {
  return new NextRequest(`http://localhost:3000/api/organizations/${order.orgId}/payments`, {
    method, headers: { cookie: 'lawscan_access=test-token', origin: 'http://localhost:3000', ...headers },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}
test('payment proxy forwards a stable key, authenticated token and original plan body', async () => {
  let captured;
  const forward = proxy(async (url, options) => { captured = { url, options }; return Response.json({ success: true, data: order }, { status: 201 }); });
  const response = await forward(req('POST', { planCode: plan.code, action: 'purchase' }, { 'Idempotency-Key': 'checkout-test-0001' }), order.orgId);
  assert.equal(response.status, 201);
  assert.equal(captured.options.headers.Authorization, 'Bearer test-token');
  assert.equal(captured.options.headers['Idempotency-Key'], 'checkout-test-0001');
  assert.deepEqual(JSON.parse(captured.options.body), { planCode: plan.code, action: 'purchase' });
  assert.equal(captured.url, `http://localhost:4000/api/v1/organizations/${order.orgId}/payments`);
});

test('per-contract reviews are no longer sold, but one paid before still reads as settled', async () => {
  const api = load('../lib/api/payments.ts', { './client': { apiRequest: async () => order } }).paymentsApi;
  assert.equal(api.createReview, undefined);
  assert.equal(state.paymentMessage({ ...order, purpose: 'contract_review', fulfilledAt: 'now' }).success, true);
  assert.match(state.paymentMessage({ ...order, purpose: 'contract_review', fulfilledAt: 'now' }).detail, /các lượt được hoàn lại/);
});

test('payment proxy rejects missing sessions, cross-origin POST and invalid identifiers before upstream', async () => {
  let count = 0;
  const forward = proxy(async () => { count++; return Response.json({}); });
  assert.equal((await forward(req('POST', {}, { cookie: '' }), order.orgId)).status, 401);
  assert.equal((await forward(req('POST', {}, { origin: 'https://evil.test' }), order.orgId)).status, 403);
  assert.equal((await forward(req('POST', {}), order.orgId)).status, 400);
  assert.equal((await forward(req('GET'), 'bad')).status, 400);
  assert.equal((await forward(req('GET'), order.orgId, '../other')).status, 400);
  assert.equal(count, 0);
});

test('same-origin validation accepts the real Host when Next normalizes localhost and rejects spoofed origins', () => {
  const normalized = { nextUrl: new URL('http://localhost:3000/api'), headers: new Headers({ host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' }) };
  assert.equal(originCheck.isSameOriginRequest(normalized), true);
  normalized.headers.set('origin', 'http://evil.test');
  assert.equal(originCheck.isSameOriginRequest(normalized), false);
  normalized.headers.set('x-forwarded-host', 'evil.test');
  assert.equal(originCheck.isSameOriginRequest(normalized), false);
});

test('sync proxy preserves backend paid-but-not-activated errors without issuing a checkout', async () => {
  let url;
  const forward = proxy(async (input) => { url = input; return Response.json({ success: false, error: { message: 'Activation pending' } }, { status: 503 }); });
  const response = await forward(req('POST'), order.orgId, String(order.orderCode), 'sync');
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.message, 'Activation pending');
  assert.ok(url.endsWith(`/${order.orderCode}/sync`));
});

test('provider connection errors return an ambiguous-state warning instead of claiming payment failed', async () => {
  const response = await proxy(async () => { throw new Error('private upstream info'); })(req('GET'), order.orgId);
  assert.equal(response.status, 503);
  assert.match((await response.json()).error.message, /Kiểm tra lịch sử/);
});

function find(node, predicate) {
  if (Array.isArray(node)) return node.flatMap(child => find(child, predicate));
  if (!node || typeof node !== 'object') return [];
  if (typeof node.type === 'function') return find(node.type(node.props), predicate);
  return [...(predicate(node) ? [node] : []), ...find(node.props?.children, predicate)];
}
function checkoutHarness({ subscription = current, items = [], create = async () => order, schedule = async () => {}, account = user, targetPlan = plan, quote } = {}) {
  // Stands in for the server quote: action from the shared rule, list price, no credit.
  const action = state.paymentAction(subscription, targetPlan);
  const serverQuote = quote ?? { planCode: targetPlan.code, action, needsSchedule: action === 'downgrade', listPrice: targetPlan.price, credit: 0, amount: action === 'downgrade' ? null : targetPlan.price, blockReason: null, blockCode: null };
  let cursor = 0;
  const slots = [], navigation = [], calls = [];
  const history = { data: { items }, isPending: false, refetch: async () => {} };
  const deps = {
    react: {
      useRef: (initial) => slots[cursor++] ??= { current: initial },
      useState: (initial) => { const index = cursor++; if (!(index in slots)) slots[index] = initial; return [slots[index], value => { slots[index] = value; }]; },
    },
    'react/jsx-runtime': jsx,
    '@/lib/subscription/billing-account': billing,
    'next/link': { __esModule: true, default: props => jsx.jsx('a', props) },
    '@/components/ui/button': { Button: props => props.asChild ? props.children : jsx.jsx('button', props) },
    '@/components/ui/icon': { Icon: props => jsx.jsx('svg', props) },
    '@/hooks/subscription/use-subscription-management': { useSubscriptionManagement: () => ({ subscription: { data: subscription, isPending: false }, schedule: { mutateAsync: schedule } }) },
    '@/hooks/subscription/use-payments': { usePaymentHistory: () => history },
    '@/hooks/subscription/use-plan-quote': { usePlanQuote: () => ({ data: serverQuote, isPending: false, refetch: async () => {} }) },
    '@/lib/api/payments': { paymentsApi: { create: async (...args) => { calls.push(args); return create(...args); } } },
    '@/lib/subscription/payment-state': state,
    '@/lib/routing/workspace-path': { workspacePath: () => '/chon-to-chuc' },
    '@/lib/subscription/subscription-plans': { formatMoney: value => `${value}đ` },
    './payment-history': { PaymentHistory: () => null },
  };
  const globals = { crypto: { randomUUID: () => 'stable-test-key' }, window: { location: { assign: value => navigation.push(value) } } };
  deps['@/hooks/subscription/use-payment-checkout'] = load('../hooks/subscription/use-payment-checkout.ts', deps, globals);
  deps['./workspace-checkout'] = load('../components/subscription/workspace-checkout.tsx', deps, globals);
  const Component = load('../components/subscription/payment-checkout.tsx', deps, globals).PaymentCheckout;
  return { calls, navigation, render: () => { cursor = 0; return find(Component({ plan: targetPlan, user: account }), () => true); } };
}
const text = node => Array.isArray(node) ? node.map(text).join('') : node?.props ? text(node.props.children) : node ?? '';

test('standalone personal checkout uses account scope without requiring organization setup', async () => {
  const account = { id: 'c'.repeat(24), orgId: null, role: 'user' };
  const personalPlan = { ...plan, code: 'personal_pro', audience: 'personal', price: 99000, memberLimit: 1 };
  const ctx = checkoutHarness({ account, targetPlan: personalPlan, subscription: { ...current, status: 'active', plan: { ...personalPlan, code: 'personal_free', price: 0 } } });
  const button = ctx.render().find(n => n.props?.['data-checkout-submit']);
  assert.ok(button);
  await button.props.onClick();
  assert.equal(ctx.calls[0][0], account.id);
  assert.equal(ctx.calls[0][1].planCode, 'personal_pro');
  assert.equal(account.orgId, null);
  assert.equal(billing.billingAccountId({ id: 'other', role: 'staff', orgId: null }), null);
});

test('personal payment result stays on order status instead of asking an authenticated user to sign in', () => {
  const Component = load('../components/subscription/payment-result.tsx', {
    'react/jsx-runtime': jsx,
    'next/link': { __esModule: true, default: props => jsx.jsx('a', props) },
    '@/components/ui/button': { Button: props => jsx.jsx('button', props) },
    '@/lib/routing/workspace-path': { workspacePath: () => '/dashboard' },
    '@/lib/subscription/billing-account': billing,
    './payment-order-status': { PaymentOrderStatus: 'fixture-order-status' },
    './payment-failed-status': { PaymentFailedStatus: 'fixture-failed-status' },
  }).PaymentResult;
  const account = { id: 'c'.repeat(24), orgId: null, role: 'user' };
  const result = Component({ user: account, orderCode: order.orderCode, cancelled: false });
  assert.equal(result.type, 'fixture-order-status');
  assert.equal(result.props.orgId, account.id);
  // The failure page shows the same order through its own view.
  const failed = Component({ user: account, orderCode: order.orderCode, cancelled: false, failed: true });
  assert.equal(failed.type, 'fixture-failed-status');
  assert.equal(failed.props.orgId, account.id);
});

test('rapid checkout clicks create one request and navigate only to its returned payOS URL', async () => {
  let resolve;
  const pending = new Promise(yes => { resolve = yes; });
  const ctx = checkoutHarness({ create: () => pending });
  const button = ctx.render().find(n => n.type === 'button');
  const first = button.props.onClick(); await button.props.onClick();
  assert.equal(ctx.calls.length, 1);
  resolve(order); await first;
  assert.deepEqual(ctx.navigation, [order.checkoutUrl]);
});

test('uncertain checkout retries reuse the key and do not claim success or navigate', async () => {
  const ctx = checkoutHarness({ create: async () => { throw new Error('Network lost'); } });
  await ctx.render().find(n => n.type === 'button').props.onClick();
  await ctx.render().find(n => n.type === 'button').props.onClick();
  assert.equal(ctx.calls.length, 2);
  assert.equal(ctx.calls[0][2], ctx.calls[1][2]);
  assert.equal(ctx.navigation.length, 0);
  assert.ok(ctx.render().some(n => n.props?.role === 'alert' && text(n).includes('Network lost')));
});

test('only an uncertain unfinished order blocks a new purchase; an abandoned payOS link is replaced; staff have no checkout action', () => {
  for (const uncertain of [{ ...order, status: 'paid', paidAt: 'now' }, { ...order, status: 'creating', checkoutUrl: null, providerError: 'Payment creation was not confirmed.' }])
    assert.equal(checkoutHarness({ items: [uncertain] }).render().filter(n => n.type === 'button').length, 0);
  const abandoned = checkoutHarness({ items: [order] }).render();
  assert.equal(abandoned.filter(n => n.type === 'button').length, 1);
  assert.match(text(abandoned), new RegExp(`Đơn #${order.orderCode} chưa thanh toán sẽ được hủy`));
  const ctx = checkoutHarness({ account: { ...user, role: 'staff' } });
  assert.equal(ctx.render().filter(n => n.type === 'button').length, 0);
  assert.equal(ctx.calls.length, 0);
});

test('paid but unactivated checkout responses return to order details instead of charging again', async () => {
  const ctx = checkoutHarness({ create: async () => ({ ...order, status: 'paid', paidAt: 'now' }) });
  await ctx.render().find(n => n.type === 'button').props.onClick();
  assert.deepEqual(ctx.navigation, [`/thanh-toan/ket-qua?orderCode=${order.orderCode}`]);
});

test('downgrade must be scheduled before a payment is created', async () => {
  let scheduled = 0;
  const ctx = checkoutHarness({ subscription: { ...current, status: 'active', plan: { ...plan, code: 'business_pro', price: 999000 } }, schedule: async () => { scheduled++; } });
  await ctx.render().find(n => n.type === 'button').props.onClick();
  assert.equal(scheduled, 1); assert.equal(ctx.calls.length, 0);
});

test('top-up orders describe the units credited and stay unfinished until fulfilled', () => {
  const topUp = { ...order, planCode: null, purpose: 'top_up', packCode: 'business_chat_300', topUpKind: 'chat', topUpUnits: 300, amount: 99000 };
  assert.equal(state.topUpKindLabel(topUp), 'chat');
  assert.equal(state.isUnfinishedPayment(topUp), true);
  const done = state.paymentMessage({ ...topUp, status: 'paid', paidAt: '2026-10-19T09:50:00Z', fulfilledAt: '2026-10-19T09:50:01Z' });
  assert.equal(done.success, true);
  assert.match(done.detail, /300 lượt chat/);
  assert.match(done.detail, /dùng ngay/);
  assert.equal(state.isUnfinishedPayment({ ...topUp, fulfilledAt: '2026-10-19T09:50:01Z' }), false);
});

test('quota errors point owners to top-ups only when a paid plan is active', () => {
  const isApiClientError = (error) => Boolean(error && error.isApi);
  const quota = load('../lib/subscription/quota-error.ts', { '@/lib/api/client': { isApiClientError } });
  assert.equal(quota.isQuotaExhausted({ isApi: true, serverCode: 'CHAT_QUOTA_EXHAUSTED' }), true);
  assert.equal(quota.isQuotaExhausted({ isApi: true, serverCode: 'DRAFTING_QUOTA_EXHAUSTED' }), true);
  assert.equal(quota.isQuotaExhausted({ isApi: true, serverCode: 'AI_PLAN_REQUIRED' }), false);
  assert.equal(quota.isQuotaExhausted(new Error('CHAT_QUOTA_EXHAUSTED')), false);
  assert.deepEqual({ ...quota.quotaRecovery({ status: 'active', plan: { price: 499000 } }) }, { href: '/subscription#mua-them-luot', label: 'Mua thêm lượt' });
  assert.equal(quota.quotaRecovery({ status: 'active', plan: { price: 0 } }).href, '/goi-dich-vu');
  assert.equal(quota.quotaRecovery({ status: 'expired', plan: null }).href, '/goi-dich-vu');
  assert.equal(quota.canBuyTopUp('owner') && quota.canBuyTopUp('user'), true);
  assert.equal(quota.canBuyTopUp('staff'), false);
});

test('only unpaid failed or expired orders use the failure page, and retrying starts the same purchase', () => {
  const base = { paidAt: null, fulfilledAt: null };
  assert.equal(state.isFailedPayment({ ...base, status: 'failed' }), true);
  assert.equal(state.isFailedPayment({ ...base, status: 'expired' }), true);
  for (const status of ['creating', 'pending', 'paid', 'cancelled']) assert.equal(state.isFailedPayment({ ...base, status }), false, status);
  // Money received outweighs a failed status: that order is handled on the result page.
  assert.equal(state.isFailedPayment({ status: 'failed', paidAt: '2026-12-01T00:00:00Z', fulfilledAt: null }), false);
  assert.equal(state.retryPaymentHref({ purpose: 'subscription', planCode: 'business_pro' }), '/pricing/confirm?plan=business_pro');
  assert.equal(state.retryPaymentHref({ purpose: 'top_up' }), '/subscription');
  assert.equal(state.retryPaymentHref({ purpose: 'contract_review', contractId: 'a'.repeat(24) }), `/contract/${'a'.repeat(24)}`);
  assert.equal(state.retryPaymentHref({ purpose: 'subscription', planCode: null }), '/pricing');
});
