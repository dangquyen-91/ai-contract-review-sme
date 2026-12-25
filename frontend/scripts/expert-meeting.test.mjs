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
const helpers = load('../lib/expert-consultation/meeting.ts', { '@/lib/api/client': { isApiClientError: error => Boolean(error?.status) } });
const now = Date.parse('2026-12-28T06:10:00Z'); // 13:10 in Vietnam

test('times are read and written in Vietnamese time', () => {
  assert.equal(helpers.formatMeetingTime('2026-12-28T07:00:00.000Z'), '14:00, Thứ Hai 28/12/2026');
  assert.equal(helpers.formatMeetingTime('2026-12-27T17:00:00.000Z'), '00:00, Thứ Hai 28/12/2026');
  assert.equal(helpers.slotToIso({ date: '2026-12-28', time: '14:00' }), '2026-12-28T07:00:00.000Z');
  assert.equal(helpers.vietnamDate(Date.parse('2026-12-27T18:00:00Z')), '2026-12-28');
  assert.deepEqual([helpers.slotTimes[0], helpers.slotTimes.at(-1)], ['07:00', '21:30']);
});

test('slots: two to five different half hours ahead, within 14 days', () => {
  const slot = (date, time) => ({ date, time });
  const good = slot('2026-12-28', '14:00'), later = slot('2026-12-29', '09:00');
  const problem = slots => helpers.slotsProblem(slots, now);
  assert.equal(problem([good, later]), '');
  assert.equal(problem([good, later, slot('', '')]), '');
  assert.match(problem([good, slot('', '')]), /2–5 khung giờ/);
  assert.equal(helpers.slotsProblem([good], now, 1), '');
  assert.match(problem([good, slot('2026-12-29', '')]), /cả ngày và giờ/);
  assert.match(problem([good, good]), /trùng/);
  assert.match(problem([slot('2026-12-28', '13:00'), later]), /đã qua/);
  assert.match(problem([good, slot('2027-01-12', '09:00')]), /14 ngày/);
});

test('the button names the next step, and is hidden when there is nothing to open', () => {
  const label = (participant, meeting, canBook = false) => helpers.meetingButtonLabel({ meeting, permissions: { canBook } }, participant);
  assert.equal(label('requester', null, true), 'Đặt lịch gặp online');
  assert.equal(label('expert', null), '');
  assert.equal(label('expert', { status: 'proposed' }), 'Có yêu cầu gặp online');
  assert.equal(label('requester', { status: 'proposed' }), 'Chờ xác nhận lịch gặp');
  assert.equal(label('requester', { status: 'confirmed', startsAt: '2026-12-28T07:00:00.000Z' }), 'Lịch gặp: 14:00, Thứ Hai 28/12/2026');
  assert.equal(label('requester', { status: 'countered' }), 'Chuyên gia đề xuất giờ khác');
  assert.equal(label('expert', { status: 'countered' }), 'Chờ người gửi chọn giờ');
  assert.equal(label('expert', { status: 'held' }), 'Biên bản cuộc gặp');
  // What the other side did is named until the next booking; what this side did itself is not.
  assert.equal(label('requester', { status: 'declined', closedBy: 'expert' }, true), 'Chuyên gia đã từ chối lịch gặp');
  assert.equal(label('requester', { status: 'cancelled', closedBy: 'expert' }, true), 'Chuyên gia đã hủy lịch gặp');
  assert.equal(label('requester', { status: 'expired', closedBy: 'expert' }, true), 'Chuyên gia chưa kịp trả lời');
  assert.equal(label('expert', { status: 'cancelled', closedBy: 'requester' }), 'Người gửi đã hủy lịch gặp');
  for (const status of ['cancelled', 'expired']) assert.equal(label('requester', { status, closedBy: 'requester' }, true), 'Đặt lịch gặp online');
  assert.equal(label('requester', { status: 'no_show', closedBy: 'expert' }, true), 'Đặt lịch gặp online');
});

test('only Google Meet room links are accepted', () => {
  for (const link of ['https://meet.google.com/abc-defg-hij', ' meet.google.com/abc-defg-hij ', 'https://meet.google.com/abc-defg-hij?authuser=0']) assert.equal(helpers.isMeetLink(link), true, link);
  for (const link of ['', 'https://meet.google.com/new', 'https://meet.google.com.evil.vn/abc-defg-hij', 'javascript:alert(1)']) assert.equal(helpers.isMeetLink(link), false, link);
});

test('the proxy forwards the attempt and protects every write', async () => {
  const calls = [];
  let origin = true;
  const { proxyExpertConsultation: proxy } = load('../lib/api/expert-consultation-proxy.ts', {
    'next/server': { NextResponse: { json: (body, options) => ({ body, ...options }) } },
    '@/lib/auth/api-session': { getApiSession: async () => ({ user: { role: 'expert' }, accessToken: 'token' }) },
    '@/lib/api/request-origin': { isSameOriginRequest: () => origin },
  }, { process: { env: {} }, fetch: async (...args) => { calls.push(args); return { status: 200, json: async () => ({ success: true }) }; } });
  const id = 'a'.repeat(24);
  const request = { nextUrl: { searchParams: new URLSearchParams('attempt=2&secret=1') }, text: async () => '{"action":"no_show"}' };
  await proxy(request, id, 'GET', 'meeting');
  assert.match(calls[0][0], /\/verification\/meeting\?attempt=2$/);
  await proxy(request, id, 'PATCH', 'meeting');
  assert.equal(calls[1][1].method, 'PATCH');
  assert.equal(calls[1][1].body, '{"action":"no_show"}');
  origin = false;
  for (const method of ['POST', 'PATCH']) assert.equal((await proxy(request, id, method, 'meeting')).status, 403);
  assert.equal(calls.length, 2);
});

test('the dialog shows each side its own actions and closes a form when the meeting changes', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost' });
  const names = ['window', 'document', 'HTMLElement', 'Node', 'IS_REACT_ACT_ENVIRONMENT'];
  const old = names.map(key => Object.getOwnPropertyDescriptor(globalThis, key));
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const ui = {
    '@/components/ui/button': { Button: ({ children, loading, asChild, type = "button", onClick, ...props }) => asChild ? children : jsx.jsx("button", { type, onClick, "aria-label": props["aria-label"], disabled: loading || props.disabled, children }) },
    '@/components/ui/input': { Input: props => jsx.jsx('input', props) },
    '@/components/ui/native-select': { NativeSelect: props => jsx.jsx('select', props) },
    '@/lib/expert-consultation/meeting': helpers,
    '@/lib/expert-consultation/schedule': load('../lib/expert-consultation/schedule.ts', { './meeting': helpers }),
  };
  const none = { canBook: false, canConfirm: false, canAnswer: false, canChangeLink: false, canJoin: false, canRecord: false, canMarkNoShow: false, canCancel: false };
  const sent = [], copied = [];
  let copyFails = true;
  const mutation = { isPending: false, error: null, reset() {}, mutate: input => sent.push(input) };
  let data, free = { hasSchedule: false, slots: [] };
  const { ExpertMeetingPanel } = load('../components/expert-consultation/expert-meeting-panel.tsx', {
    ...ui,
    './meeting-room-link': load('../components/expert-consultation/meeting-room-link.tsx', ui, { navigator: { clipboard: { writeText: async value => { if (copyFails) throw new Error('blocked'); copied.push(value); } } } }),
    './expert-meeting-forms': load('../components/expert-consultation/expert-meeting-forms.tsx', ui),
    '@/hooks/expert-consultation/use-expert-schedule': { useFreeSlots: () => ({ data: free }) },
    '@/hooks/expert-consultation/use-expert-meeting': { useExpertMeeting: () => ({ query: { data }, book: mutation, update: mutation }) },
  });
  const root = createRoot(document.getElementById('root'));
  const show = async (participant, permissions, meeting) => {
    data = { attempt: 1, status: 'in_progress', permissions: { ...none, ...permissions }, meeting };
    await React.act(async () => root.render(jsx.jsx(ExpertMeetingPanel, { reviewId: 'r', attempt: 1, participant, findings: [{ id: 'f1', title: 'Phạt vi phạm' }] })));
  };
  const text = () => document.body.textContent;
  const click = async label => React.act(async () => [...document.querySelectorAll('button')].find(button => button.textContent === label).click());
  const base = { id: 'm', question: '<b>Điều 5?</b>', slots: ['2099-01-05T07:00:00.000Z', '2099-01-06T07:00:00.000Z'], startsAt: null, link: null, minutes: null, findings: [], closeReason: null, closedBy: null };
  try {
    await show('requester', { canBook: true }, null);
    await click('Gửi yêu cầu gặp');
    assert.match(text(), /Vui lòng nhập nội dung cần trao đổi/);
    assert.equal(sent.length, 0);
    // Rows can be added up to five and taken away down to two.
    assert.equal(document.querySelectorAll('button[aria-label^="Xóa"]').length, 0);
    for (let i = 0; i < 3; i++) await click('Thêm khung giờ');
    assert.equal(document.querySelectorAll('input[type=date]').length, 5);
    assert.doesNotMatch(text(), /Thêm khung giờ/);
    await React.act(async () => document.querySelector('button[aria-label^="Xóa"]').click());
    assert.equal(document.querySelectorAll('input[type=date]').length, 4);

    await show('requester', { canCancel: true }, { ...base, status: 'proposed' });
    assert.match(text(), /Đang chờ chuyên gia chọn giờ/);
    assert.doesNotMatch(text(), /Tạo phòng Meet|Gửi yêu cầu gặp/);
    assert.equal(document.querySelector('b'), null);

    await show('expert', { canConfirm: true }, { ...base, status: 'proposed' });
    await click('Xác nhận lịch');
    assert.match(text(), /Vui lòng chọn một khung giờ/);
    await React.act(async () => document.querySelector('input[type=radio]').click());
    await click('Xác nhận lịch');
    assert.match(text(), /https:\/\/meet\.google\.com\/abc-defg-hij/);
    assert.equal(sent.length, 0);
    await click('Đề xuất giờ khác');
    await click('Gửi đề xuất');
    assert.match(text(), /Vui lòng chọn 1–5 khung giờ/);
    await click('Quay lại');
    // The first answer is kept while the expert looks at another form.
    assert.equal(document.querySelector('input[type=radio]').checked, true);
    await click('Từ chối');
    await click('Từ chối lịch');
    assert.match(text(), /Vui lòng nhập lý do/);

    const countered = { ...base, status: 'countered' };
    await show('requester', { canAnswer: true, canCancel: true }, countered);
    assert.match(text(), /đề xuất khung giờ khác/);
    await click('Chọn giờ khác');
    await click('Gửi giờ mới');
    assert.match(text(), /Vui lòng chọn 2–5 khung giờ/);
    await click('Quay lại');
    await React.act(async () => document.querySelector('input[type=radio]').click());
    await click('Xác nhận lịch');
    assert.equal(JSON.stringify(sent), JSON.stringify([{ meetingId: 'm', action: 'accept', startsAt: base.slots[0] }]));
    await show('expert', { canCancel: true }, countered);
    assert.match(text(), /Đang chờ người gửi chọn/);
    assert.equal(document.querySelector('form'), null);

    // With a schedule the requester picks a day, then one of its free times.
    sent.length = 0;
    free = { hasSchedule: true, slots: ['2099-01-05T07:00:00.000Z', '2099-01-05T08:00:00.000Z', '2099-01-06T07:00:00.000Z'] };
    await show('requester', { canAnswer: true, canCancel: true }, countered);
    await click('Chọn giờ khác');
    assert.equal(document.querySelector('input[type=date]'), null);
    const options = index => [...document.querySelectorAll('select')[index].options].map(option => option.textContent);
    const choose = async (index, value) => React.act(async () => { const select = document.querySelectorAll('select')[index]; select.value = value; select.dispatchEvent(new dom.window.Event('change', { bubbles: true })); });
    assert.deepEqual(options(0), ['Chọn ngày', 'Thứ Hai, 05/01', 'Thứ Ba, 06/01']);
    await click('Gửi giờ mới');
    assert.match(text(), /Vui lòng chọn ngày và giờ gặp/);
    await choose(0, '2099-01-05');
    assert.deepEqual(options(1), ['Chọn giờ', '14:00', '15:00']);
    await choose(1, free.slots[1]);
    // Someone else takes it first.
    const all = free;
    free = { hasSchedule: true, slots: [all.slots[0], all.slots[2]] };
    await show('requester', { canAnswer: true, canCancel: true }, countered);
    await click('Gửi giờ mới');
    assert.match(text(), /Giờ này không còn trống/);
    assert.equal(sent.length, 0);
    await choose(1, free.slots[0]);
    await click('Gửi giờ mới');
    assert.equal(JSON.stringify(sent), JSON.stringify([{ meetingId: 'm', action: 'pick_free', startsAt: free.slots[0] }]));
    await click('Không có giờ phù hợp? Đề xuất giờ khác');
    assert.equal(document.querySelectorAll('input[type=date]').length, 2);
    free = { hasSchedule: true, slots: [] };
    await show('requester', { canAnswer: true, canCancel: true }, countered);
    assert.match(text(), /Chuyên gia đã kín lịch trong 14 ngày tới/);
    free = { hasSchedule: false, slots: [] };
    // The expert has nothing left to choose, only the link to add.
    await show('expert', { canConfirm: true }, { ...base, id: 'picked', status: 'proposed', fromSchedule: true, slots: base.slots.slice(0, 1) });
    assert.match(text(), /đã chọn một khung giờ bạn nhận hẹn/);
    assert.equal(document.querySelector('input[type=radio]').checked, true);

    const link = 'https://meet.google.com/abc-defg-hij';
    const confirmed = { ...base, status: 'confirmed', startsAt: base.slots[0], link };
    await show('requester', { canCancel: true }, confirmed);
    assert.match(text(), /Đã xác nhận: 14:00/);
    // The room is there before the join button, opens in a new tab and can be copied.
    assert.equal(document.querySelectorAll('a').length, 1);
    assert.equal(document.querySelector('a').textContent, link);
    assert.equal(document.querySelector('a').href, link);
    assert.equal(document.querySelector('a').target, '_blank');
    await click('Sao chép');
    assert.match(text(), /chưa cho sao chép/);
    copyFails = false;
    await click('Sao chép');
    assert.match(text(), /Đã sao chép/);
    assert.deepEqual(copied, [link]);
    await click('Hủy lịch');
    await show('requester', { canJoin: true }, confirmed);
    assert.equal(document.querySelectorAll('a').length, 2);
    assert.equal(document.querySelector('a').href, link);
    assert.equal(document.querySelector('a').rel, 'noopener noreferrer');

    await show('expert', { canJoin: true, canRecord: true }, confirmed);
    await click('Ghi biên bản');
    assert.match(text(), /Phạt vi phạm/);
    await show('expert', {}, { ...base, status: 'cancelled', closedBy: 'requester', closeReason: 'Bận' });
    assert.match(text(), /Người gửi đã hủy lịch gặp/);
    assert.match(text(), /Bận/);
    assert.equal(document.querySelector('form'), null);

    // How the last meeting ended is read before booking again, not repeated above the form.
    await show('requester', { canBook: true }, { ...base, status: 'cancelled', closedBy: 'expert', closeReason: 'Bận' });
    assert.match(text(), /Chuyên gia đã hủy lịch gặp.*Lý do: Bận/);
    await click('Đặt lịch khác');
    assert.doesNotMatch(text(), /đã hủy lịch gặp|Bận/);
    await click('Hủy');
    assert.match(text(), /Lý do: Bận/);
    await show('requester', { canBook: true }, { ...base, status: 'expired', closedBy: 'expert' });
    assert.match(text(), /Chuyên gia chưa kịp trả lời nên yêu cầu gặp đã hết hạn.*Đặt lịch khác/);
  } finally {
    await React.act(async () => root.unmount());
    dom.window.close();
    names.forEach((key, index) => old[index] ? Object.defineProperty(globalThis, key, old[index]) : delete globalThis[key]);
  }
});
