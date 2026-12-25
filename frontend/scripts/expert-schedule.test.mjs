import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as React from 'react';
import * as jsx from 'react/jsx-runtime';
import * as icons from 'lucide-react';
import { JSDOM } from 'jsdom';
import { withBackendHelper } from './fixtures/inline-backend.mjs';

function load(file, dependencies = {}, globals = {}) {
  const exports = {};
  const source = withBackendHelper(ts.transpileModule(fs.readFileSync(new URL(file, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText);
  vm.runInNewContext(source, { exports, Date, Intl, URLSearchParams, AbortSignal, require: name => {
    if (name in dependencies) return dependencies[name];
    if (name === 'react') return React;
    if (name === 'react/jsx-runtime') return jsx;
    if (name === 'lucide-react') return icons;
    throw new Error(`Missing dependency ${name}`);
  }, ...globals });
  return exports;
}
const meeting = load('../lib/expert-consultation/meeting.ts', { '@/lib/api/client': { isApiClientError: () => false } });
const helpers = load('../lib/expert-consultation/schedule.ts', { './meeting': meeting });
const plain = value => JSON.parse(JSON.stringify(value));
const range = (from, to) => ({ from, to });

test('ranges of a day: complete, an hour or longer, not overlapping', () => {
  assert.equal(helpers.rangesProblem([]), '');
  assert.equal(helpers.rangesProblem([range('08:00', '10:00'), range('10:00', '11:00')]), '');
  assert.match(helpers.rangesProblem([range('08:00', '')]), /bắt đầu và giờ kết thúc/);
  for (const item of [range('10:00', '08:00'), range('08:00', '08:30')]) assert.match(helpers.rangesProblem([item]), /ít nhất 1 tiếng/);
  assert.match(helpers.rangesProblem([range('10:00', '12:00'), range('08:00', '11:00')]), /chồng lên nhau/);
});

test('a new range starts with a usual one that is still free', () => {
  assert.deepEqual(plain(helpers.nextRange([])), range('08:00', '11:00'));
  assert.deepEqual(plain(helpers.nextRange([range('08:00', '11:00')])), range('14:00', '17:00'));
  assert.deepEqual(plain(helpers.nextRange([range('07:00', '22:00')])), range('', ''));
});

test('the free hours of a day are added up', () => {
  assert.equal(helpers.hoursLabel([]), '0 giờ');
  assert.equal(helpers.hoursLabel([range('08:00', '11:00'), range('14:30', '16:00')]), '4,5 giờ');
});

test('weeks start on Monday, also across months and years', () => {
  for (const date of ['2026-12-28', '2026-12-31', '2027-01-03']) assert.equal(helpers.mondayOf(date), '2026-12-28');
  assert.equal(helpers.addDays('2026-12-28', 7), '2027-01-04');
  assert.equal(helpers.weekdayName('2027-01-03'), 'Chủ Nhật');
});

test('a change goes to every week or to one date, and a date with its own ranges is left alone', () => {
  const morning = range('08:00', '11:00'), evening = range('19:00', '21:00');
  let schedule = helpers.setEveryWeek({ weekly: [{ day: 2, ...evening }], dates: [] }, '2026-12-28', [morning]);
  const on = date => plain(helpers.rangesOn(schedule, date));
  assert.deepEqual([on('2026-12-28'), on('2027-01-04')], [{ ranges: [morning], own: false }, { ranges: [morning], own: false }]);
  assert.deepEqual(on('2026-12-29').ranges, [evening]);
  // This Monday free, next Monday off.
  schedule = helpers.setOneDate(schedule, '2027-01-04', []);
  assert.deepEqual([on('2026-12-28').ranges, on('2027-01-04'), on('2027-01-11').ranges], [[morning], { ranges: [], own: true }, [morning]]);
  schedule = helpers.setEveryWeek(schedule, '2026-12-28', [evening]);
  assert.deepEqual([on('2027-01-04').ranges, on('2027-01-11').ranges], [[], [evening]]);
  schedule = helpers.setOneDate(schedule, '2027-01-04', null);
  assert.deepEqual(on('2027-01-04'), { ranges: [evening], own: false });
});

test('free times are grouped by Vietnamese day', () => {
  assert.deepEqual(plain(helpers.slotsByDay(['2026-12-28T16:30:00.000Z', '2026-12-28T17:00:00.000Z'])), [
    { date: '2026-12-28', times: [{ startsAt: '2026-12-28T16:30:00.000Z', time: '23:30' }] },
    { date: '2026-12-29', times: [{ startsAt: '2026-12-28T17:00:00.000Z', time: '00:00' }] },
  ]);
  assert.equal(helpers.formatDay('2026-12-28'), 'Thứ Hai, 28/12');
});

test('the schedule proxy is for experts, protects saving and drops query values', async () => {
  const calls = [];
  let role = 'expert', origin = true;
  const { proxyOwnSchedule, proxyExpertConsultation } = load('../lib/api/expert-consultation-proxy.ts', {
    'next/server': { NextResponse: { json: (body, options) => ({ body, ...options }) } },
    '@/lib/auth/api-session': { getApiSession: async () => ({ user: { role }, accessToken: 'token' }) },
    '@/lib/api/request-origin': { isSameOriginRequest: () => origin },
  }, { process: { env: {} }, fetch: async (...args) => { calls.push(args); return { status: 200, json: async () => ({ success: true }) }; } });
  const request = { nextUrl: { searchParams: new URLSearchParams('expertId=1') }, text: async () => '{"weekly":[]}' };
  await proxyOwnSchedule(request, 'GET');
  await proxyOwnSchedule(request, 'PUT');
  assert.match(calls[0][0], /\/expert-schedule\/mine$/);
  assert.equal(calls[1][1].method, 'PUT');
  assert.equal(calls[1][1].body, '{"weekly":[]}');
  origin = false;
  assert.equal((await proxyOwnSchedule(request, 'PUT')).status, 403);
  role = 'user';
  assert.equal((await proxyOwnSchedule(request, 'GET')).status, 403);
  assert.equal((await proxyExpertConsultation(request, '../x', 'GET', 'meeting/slots')).status, 400);
  assert.equal(calls.length, 2);
});

test('the page shows real weeks and changes every week or one date', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost' });
  const names = ['window', 'document', 'HTMLElement', 'Node', 'IS_REACT_ACT_ENVIRONMENT'];
  const old = names.map(key => Object.getOwnPropertyDescriptor(globalThis, key));
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const pass = tag => ({ loading, asChild, variant, size, ...props }) => jsx.jsx(tag, tag === 'button' ? { type: 'button', ...props, disabled: loading || props.disabled } : props);
  const saved = [];
  const save = { isPending: false, isError: false, isSuccess: false, reset() { save.isSuccess = false; }, mutate(input, { onSuccess }) { saved.push(plain(input)); save.isSuccess = true; onSuccess(input); } };
  const data = {
    weekly: [{ day: 1, ...range('08:00', '11:00') }], dates: [],
    meetings: [{ id: 'm', reviewId: 'r'.repeat(24), status: 'confirmed', startsAt: '2099-01-05T07:00:00.000Z', inSchedule: false }],
  };
  const { ExpertScheduleWorkspace } = load('../components/expert-verification/expert-schedule.tsx', {
    'next/link': { default: pass('a'), __esModule: true },
    '@/components/ui/badge': { Badge: pass('span') },
    '@/components/ui/button': { Button: pass('button') },
    '@/components/ui/dialog': { Dialog: props => props.children, DialogContent: pass('section'), DialogHeader: pass('div'), DialogTitle: pass('h2'), DialogDescription: pass('p') },
    '@/components/ui/input': { Input: pass('input') },
    '@/components/ui/native-select': { NativeSelect: pass('select') },
    '@/config/routes': { routes: { expertVerification: '/expert-verification' } },
    '@/hooks/expert-consultation/use-expert-schedule': { useOwnSchedule: () => ({ query: { data }, save }) },
    '@/lib/expert-consultation/meeting': meeting,
    '@/lib/expert-consultation/schedule': helpers,
    './verification-data-state': { VerificationDataError: () => null, VerificationListSkeleton: () => null },
  });
  const root = createRoot(document.getElementById('root'));
  const text = () => document.body.textContent;
  const group = name => document.querySelector(`[role=group][aria-label="${name}"]`);
  const press = async button => React.act(async () => button.click());
  const button = (label, scope = document) => [...scope.querySelectorAll('button')].find(item => item.textContent === label);
  const set = async (element, value) => React.act(async () => {
    Object.getOwnPropertyDescriptor(dom.window[element.tagName === 'SELECT' ? 'HTMLSelectElement' : 'HTMLInputElement'].prototype, 'value').set.call(element, value);
    element.dispatchEvent(new dom.window.Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });
  try {
    await React.act(async () => root.render(jsx.jsx(ExpertScheduleWorkspace, {})));
    assert.match(text(), /14:00, Thứ Hai 05\/01\/2099.*Đã xác nhận.*Ngoài giờ nhận hẹn/);
    assert.equal(document.querySelector('a').getAttribute('href'), `/expert-verification/${'r'.repeat(24)}`);
    // The week after next is ahead in full, whatever day the test runs on.
    const label = text => document.querySelector(`[aria-label="${text}"]`);
    const send = async () => React.act(async () => document.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })));
    const thisMonday = helpers.mondayOf(meeting.vietnamDate(Date.now()));
    const monday = helpers.addDays(thisMonday, 14), later = helpers.addDays(thisMonday, 21);
    const name = helpers.formatDay(monday), next = helpers.formatDay(later);
    assert.match(text(), /Hôm nay, /);
    assert.equal(button('Tuần trước').disabled, true);
    assert.equal(button('Lưu thay đổi').disabled, true);
    await press(button('Tuần sau'));
    await press(button('Tuần sau'));
    assert.equal(group(name).textContent, '08:00–11:00Nghỉ ngày này');
    assert.match(group(helpers.formatDay(helpers.addDays(monday, 1))).textContent, /Không nhận hẹn/);

    // A range that does not fit stays out of the schedule.
    await press(label(`${name}, thêm khung giờ`));
    await set(document.querySelectorAll('select')[0], '10:00');
    await send();
    assert.match(document.querySelector('form').textContent, /chồng lên nhau/);
    await set(document.querySelectorAll('select')[0], '15:00');
    await send();
    assert.equal(document.querySelector('form'), null);
    assert.equal(group(name).textContent, '08:00–11:0015:00–17:00Nghỉ ngày này');

    // Changed on this date only: the other weeks stay.
    await press(label(`${name}, sửa 08:00 đến 11:00`));
    await set(document.querySelectorAll('select')[1], '10:00');
    await press(document.querySelectorAll('input[type=radio]')[1]);
    await send();
    assert.equal(group(name).textContent, 'Riêng ngày này08:00–10:0015:00–17:00Dùng giờ hàng tuần');
    // The date field opens the week of any day.
    const date = document.querySelector('input[type=date]');
    await set(date, '2000-01-01');
    assert.ok(group(name));
    await set(date, helpers.addDays(later, 3));
    assert.equal(group(next).textContent, '08:00–11:0015:00–17:00Nghỉ ngày này');
    // Taking a range away asks too, and starts with this date only.
    await press(label(`${next}, xóa 15:00 đến 17:00`));
    assert.equal(document.querySelectorAll('input[type=radio]')[1].checked, true);
    await press(document.querySelectorAll('input[type=radio]')[0]);
    await send();
    await press(label(`${next}, nghỉ ngày này`));
    assert.match(group(next).textContent, /Nghỉ cả ngày/);
    assert.match(text(), /Bạn có thay đổi chưa lưu/);

    await press(button('Lưu thay đổi'));
    assert.deepEqual(saved, [{
      weekly: [{ day: 1, ...range('08:00', '11:00') }],
      dates: [{ date: monday, ranges: [range('08:00', '10:00'), range('15:00', '17:00')] }, { date: later, ranges: [] }],
    }]);
    assert.match(text(), /Đã lưu thay đổi\. Bạn còn 1 cuộc hẹn ngoài giờ nhận hẹn\. Các cuộc hẹn này vẫn giữ nguyên\./);
    assert.doesNotMatch(text(), /chưa lưu/);
    await press(label(`${next}, dùng lại giờ hàng tuần`));
    assert.equal(group(next).textContent, '08:00–11:00Nghỉ ngày này');
    // The confirmation goes away with the next change.
    assert.doesNotMatch(text(), /Đã lưu thay đổi/);
    // A day that has passed can only be changed for every week.
    await press(button('Tuần hiện tại'));
    if (thisMonday < meeting.vietnamDate(Date.now())) {
      await press(label(`${helpers.formatDay(thisMonday)}, thêm khung giờ`));
      assert.equal(document.querySelector('input[type=radio]'), null);
      assert.match(document.querySelector('form').textContent, /áp dụng cho mọi Thứ Hai/);
    }
  } finally {
    await React.act(async () => root.unmount());
    dom.window.close();
    names.forEach((key, index) => old[index] ? Object.defineProperty(globalThis, key, old[index]) : delete globalThis[key]);
  }
});
