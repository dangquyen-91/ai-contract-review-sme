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
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText);
  vm.runInNewContext(source, { exports, URLSearchParams, AbortSignal, Promise, Math, require: name => {
    if (name in dependencies) return dependencies[name];
    throw new Error(`Missing dependency ${name}`);
  }, ...globals });
  return exports;
}

function newTickets() {
  let issued = 0;
  return async () => ({ ticket: `t${++issued}`, url: 'http://backend.test' });
}
function harness(getTicket = newTickets()) {
  const sockets = [], timers = [], events = [];
  const { openChatSocket } = load('../lib/expert-consultation/chat-socket.ts', {
    '@/lib/api/client': { isApiClientError: error => Boolean(error?.status) },
    'socket.io-client': { io: (url, options) => {
      const handlers = {};
      const socket = { url, options, connected: false, sent: [], on: (name, fn) => { handlers[name] = fn; }, emit: (...args) => socket.sent.push(args),
        close: () => { socket.closed = true; }, fire: (name, value) => { if (name === 'connect') socket.connected = true; if (name === 'disconnect') socket.connected = false; handlers[name](value); } };
      sockets.push(socket);
      return socket;
    } },
  }, { setTimeout: (fn, delay) => timers.push({ fn, delay }), clearTimeout: () => {} });
  const chat = openChatSocket(() => getTicket(), {
    onChanged: () => events.push('changed'), onPresence: value => events.push(value),
    onTyping: (from, typing) => events.push([from, typing]), onConnected: value => events.push(value),
  });
  return { chat, sockets, timers, events };
}
const settle = () => new Promise(resolve => setImmediate(resolve));

test('the socket uses WebSocket only, with a ticket, and relays every signal', async () => {
  const { chat, sockets, events } = harness();
  await settle();
  const [socket] = sockets;
  assert.equal(socket.url, 'http://backend.test');
  assert.equal(JSON.stringify(socket.options.transports), '["websocket"]');
  assert.equal(socket.options.auth.ticket, 't1');
  chat.sendTyping(true);
  assert.equal(socket.sent.length, 0, 'nothing is sent before connecting');
  socket.fire('connect'); socket.fire('changed'); socket.fire('presence', { requester: true, expert: false });
  socket.fire('typing', { from: 'expert', typing: true });
  assert.deepEqual(events, [true, 'changed', { requester: true, expert: false }, ['expert', true]]);
  chat.sendTyping(true);
  assert.deepEqual(socket.sent, [['typing', true]]);
});

test('a lost connection reconnects with a new ticket and growing delays', async () => {
  const { sockets, timers, events } = harness();
  await settle();
  sockets[0].fire('connect'); sockets[0].fire('disconnect');
  assert.deepEqual(events, [true, false]);
  assert.equal(timers[0].delay, 1000);
  timers[0].fn(); await settle();
  assert.equal(sockets[1].options.auth.ticket, 't2');
  sockets[1].fire('connect_error');
  assert.equal(timers[1].delay, 2000);
  timers[1].fn(); await settle();
  sockets[2].fire('connect'); sockets[2].fire('disconnect');
  assert.equal(timers[2].delay, 1000, 'a successful connection resets the delay');
});

test('refused access stops retrying; temporary failures and rate limits do not', async () => {
  for (const [status, retries] of [[404, 0], [409, 0], [401, 0], [429, 1], [503, 1], [undefined, 1]]) {
    const { sockets, timers } = harness(async () => { throw Object.assign(new Error('x'), { status }); });
    await settle();
    assert.equal(sockets.length, 0);
    assert.equal(timers.length, retries, String(status));
  }
});

test('closing stops the socket and never reconnects', async () => {
  const { chat, sockets, timers } = harness();
  await settle();
  chat.close();
  assert.equal(sockets[0].closed, true);
  sockets[0].fire('disconnect');
  assert.equal(timers.length, 0);
  const early = harness();
  early.chat.close(); await settle();
  assert.equal(early.sockets.length, 0);
});

test('the ticket route adds the public socket address and passes refusals through', async () => {
  const calls = [];
  let upstream = () => Response.json({ success: true, data: { ticket: 'abc' } }, { status: 201 });
  const env = { API_BASE_URL: 'http://internal:4000' };
  const proxy = load('../lib/api/expert-consultation-proxy.ts', {
    'next/server': { NextResponse },
    '@/lib/auth/api-session': { getApiSession: async () => ({ user: { role: 'user' }, accessToken: 'token' }) },
    '@/lib/api/request-origin': { isSameOriginRequest: () => true },
    '@/lib/api/backend': load('../lib/api/backend.ts', {}, { process: { env } }),
  }, { process: { env }, fetch: async (url, options) => { calls.push({ url: String(url), options }); return upstream(); } });
  const id = 'a'.repeat(24);
  const request = () => new NextRequest('http://localhost/api/x', { method: 'POST', body: '{"attempt":1}' });
  let response = await proxy.proxyExpertChatTicket(request(), id);
  assert.equal(response.status, 201);
  assert.deepEqual((await response.json()).data, { ticket: 'abc', url: 'http://internal:4000' });
  assert.match(calls[0].url, /\/verification\/chat-ticket$/);
  env.REALTIME_URL = 'https://api.lawscan.test';
  assert.equal((await (await proxy.proxyExpertChatTicket(request(), id)).json()).data.url, 'https://api.lawscan.test');
  upstream = () => Response.json({ success: false, error: { message: 'x' } }, { status: 404 });
  response = await proxy.proxyExpertChatTicket(request(), id);
  assert.equal(response.status, 404);
});
