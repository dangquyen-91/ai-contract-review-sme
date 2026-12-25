// The expert chat WebSocket: tickets, access, change signals, presence and typing.
const { createServer } = require('http');
const express = require('express');
const http = require('supertest');
const jwt = require('jsonwebtoken');
const { io: connect } = require('socket.io-client');
const {
  start, stop, claimed, requested, personal, actorOf, message, confirmAll, expectError, UserModel, randomUUID,
} = require('./helpers/experts');
const realtime = require('../dist/services/review/expertChatRealtime.service');
const { errorHandler } = require('../dist/middlewares/errorHandler');

let server, origin, sockets = [];
beforeAll(async () => {
  await start();
  const app = express();
  app.use(express.json());
  app.use('/reviews', require('../dist/routes/review.routes').default);
  app.use(errorHandler);
  server = createServer(app);
  realtime.attachExpertChat(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});
afterEach(() => { sockets.forEach((socket) => socket.close()); sockets = []; });
afterAll(async () => {
  realtime.closeExpertChat();
  await new Promise((resolve) => server.close(resolve));
  await stop();
});

const bearer = (user) => `Bearer ${user.testSession.accessToken}`;
const post = (ctx, user, path, body = {}) =>
  http(server).post(`/reviews/${ctx.review}/verification/${path}`).set('Authorization', bearer(user)).send(body);
/** Records every event so a test can wait for one that already arrived. */
function open(ticket) {
  const socket = connect(origin, { path: realtime.CHAT_SOCKET_PATH, transports: ['websocket'], reconnection: false, forceNew: true, auth: { ticket } });
  socket.log = [];
  socket.onAny((event, data) => socket.log.push([event, data]));
  sockets.push(socket);
  return new Promise((resolve, reject) => { socket.on('connect', () => resolve(socket)); socket.on('connect_error', reject); });
}
async function until(check) {
  for (let i = 0; i < 100; i++) { if (check()) return; await new Promise((resolve) => setTimeout(resolve, 20)); }
  throw new Error('Timed out waiting for a socket event');
}
const quiet = () => new Promise((resolve) => setTimeout(resolve, 150));
const last = (socket, event) => socket.log.filter(([name]) => name === event).at(-1)?.[1];
const count = (socket, event) => socket.log.filter(([name]) => name === event).length;
async function join(ctx, user) {
  const response = await post(ctx, user, 'chat-ticket', { attempt: 1 });
  expect(response.status).toBe(201);
  return open(response.body.data.ticket);
}

test('a new message signals both sides without carrying its content', async () => {
  const ctx = await claimed();
  const requester = await join(ctx, ctx.requester);
  const expert = await join(ctx, ctx.expert);
  const body = message('Nội dung bí mật');
  expect((await post(ctx, ctx.expert, 'messages', body)).status).toBe(201);
  await until(() => count(requester, 'changed') === 1 && count(expert, 'changed') === 1);
  expect(JSON.stringify(requester.log)).not.toContain('bí mật');
  // A replayed request stores nothing, so it signals nothing.
  expect((await post(ctx, ctx.expert, 'messages', body)).status).toBe(200);
  await quiet();
  expect(count(requester, 'changed')).toBe(1);
});

test('presence follows both sides and typing reaches only the other side', async () => {
  const ctx = await claimed();
  const requester = await join(ctx, ctx.requester);
  await until(() => last(requester, 'presence')?.requester === true);
  expect(last(requester, 'presence')).toEqual({ requester: true, expert: false });
  const expert = await join(ctx, ctx.expert);
  await until(() => last(requester, 'presence').expert);
  expert.emit('typing', true);
  expert.emit('typing', true); // throttled
  expert.emit('typing', { typing: true }); // malformed
  await until(() => last(requester, 'typing'));
  await quiet();
  expect(count(requester, 'typing')).toBe(1);
  expect(last(requester, 'typing')).toEqual({ from: 'expert', typing: true });
  expect(count(expert, 'typing')).toBe(0);
  expert.close();
  await until(() => last(requester, 'presence').expert === false);
  expect(last(requester, 'typing')).toEqual({ from: 'expert', typing: false });
});

test('the waiting requester is told when an expert accepts, approves or returns', async () => {
  const ctx = await requested();
  const requester = await join(ctx, ctx.requester);
  expect((await post(ctx, ctx.expert, 'start')).status).toBe(200);
  await until(() => count(requester, 'changed') === 1);
  await confirmAll(ctx);
  expect((await post(ctx, ctx.expert, 'approve')).status).toBe(200);
  await until(() => count(requester, 'changed') === 2);

  const other = await claimed();
  const waiting = await join(other, other.requester);
  expect((await post(other, other.expert, 'return', { reason: 'Thiếu phụ lục.' })).status).toBe(200);
  await until(() => count(waiting, 'changed') === 1);
  expect(count(requester, 'changed')).toBe(2);
  await expectError(realtime.issueChatTicket(actorOf(other.requester), other.review, 1), 'Cuộc trao đổi đã kết thúc.', 409);
});

test('people outside the conversation get no ticket', async () => {
  const ctx = await claimed();
  const stranger = await personal();
  expect((await post(ctx, stranger.owner, 'chat-ticket', { attempt: 1 })).status).toBe(404);
  expect((await post(ctx, ctx.requester, 'chat-ticket', {})).status).toBe(400);
  expect((await http(server).post(`/reviews/${ctx.review}/verification/chat-ticket`).send({ attempt: 1 })).status).toBe(401);
});

test('missing, forged, expired and access tokens cannot open a socket', async () => {
  const ctx = await claimed();
  const forged = jwt.sign({ sub: ctx.requester.id, reviewId: ctx.review, attempt: 1 }, process.env.JWT_ACCESS_SECRET);
  for (const ticket of [undefined, 'x', { a: 1 }, forged, ctx.requester.testSession.accessToken])
    await expect(open(ticket)).rejects.toThrow('Không thể kết nối cuộc trao đổi.');
  const { ticket } = await realtime.issueChatTicket(actorOf(ctx.requester), ctx.review, 1);
  jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 31_000);
  try { await expect(open(ticket)).rejects.toThrow('Không thể kết nối cuộc trao đổi.'); } finally { jest.restoreAllMocks(); }
  // A ticket is not an access token either.
  const asToken = await http(server).get(`/reviews/${ctx.review}/verification/messages`).set('Authorization', `Bearer ${ticket}`);
  expect(asToken.status).toBe(401);
});

test('an account locked after the ticket was issued cannot connect', async () => {
  const ctx = await claimed();
  const { ticket } = await realtime.issueChatTicket(actorOf(ctx.requester), ctx.review, 1);
  await UserModel.updateOne({ _id: ctx.requester._id }, { $set: { isActive: false } });
  await expect(open(ticket)).rejects.toThrow('Không thể kết nối cuộc trao đổi.');
});

test('conversations are isolated from each other', async () => {
  const [first, second] = [await claimed(), await claimed()];
  const outsider = await join(second, second.requester);
  await join(first, first.requester);
  await post(first, first.expert, 'messages', message('Chỉ cho hợp đồng 1', 1, randomUUID()));
  await quiet();
  expect(count(outsider, 'changed')).toBe(0);
  expect(last(outsider, 'presence')).toEqual({ requester: true, expert: false });
});
