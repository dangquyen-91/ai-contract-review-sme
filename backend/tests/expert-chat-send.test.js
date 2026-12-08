// Unit test cases for EXP-13 sendExpertMessage (UTCID01–UTCID07 in the test-case sheet).
const {
  start, stop, requested, claimed, personal, expectError, actorOf, message, randomUUID, request, startVerification,
  returnVerification, approveVerification, confirmAll, messagesOf,
} = require('./helpers/experts');
const { sendExpertMessage } = require('../dist/services/review/expertChat.service');

beforeAll(start);
afterAll(stop);
const CLOSED = 'Chỉ có thể gửi tin nhắn khi chuyên gia đang xác minh.';
const send = (ctx, user, input) => sendExpertMessage(actorOf(user), ctx.review, input);

test('UTCID01: the requester and the expert send messages numbered in order', async () => {
  const ctx = await claimed();
  const asked = await send(ctx, ctx.requester, message('Điều 3 có hợp pháp không?'));
  const answered = await send(ctx, ctx.expert, message('Không, cần báo trước ít nhất 30 ngày.'));
  expect(asked).toMatchObject({ replayed: false, message: { senderType: 'requester', senderName: ctx.requester.name, content: 'Điều 3 có hợp pháp không?', attempt: 1 } });
  expect(answered.message).toMatchObject({ senderType: 'expert', senderName: ctx.expert.name });
  expect((await messagesOf(ctx.contract._id)).map((m) => m.sequence)).toEqual([1, 2]);
});

test('UTCID02: sending the same message ID again returns the first message without storing a copy', async () => {
  const ctx = await claimed();
  const input = message('Tôi cần gửi thêm phụ lục không?');
  const first = await send(ctx, ctx.requester, input);
  const again = await send(ctx, ctx.requester, input);
  expect(again).toMatchObject({ replayed: true, message: { id: first.message.id } });
  expect((await messagesOf(ctx.contract._id)).length).toBe(1);
});

test('UTCID03: the same message ID with other content is rejected', async () => {
  const ctx = await claimed();
  const clientMessageId = randomUUID();
  await send(ctx, ctx.requester, message('Nội dung đầu', 1, clientMessageId));
  await expectError(send(ctx, ctx.requester, message('Nội dung khác', 1, clientMessageId)), 'Mã tin nhắn đã được dùng cho nội dung khác.', 409);
});

test('UTCID04: no message can be sent before an expert claims the request', async () => {
  const ctx = await requested();
  await expectError(send(ctx, ctx.requester, message('Xin chào')), CLOSED, 409);
});

test('UTCID05: no message can be sent after the verification is approved', async () => {
  const ctx = await claimed();
  await confirmAll(ctx);
  await approveVerification(ctx.expert.id, ctx.review);
  await expectError(send(ctx, ctx.expert, message('Đã duyệt xong.')), CLOSED, 409);
});

test('UTCID06: no message can be sent to an earlier attempt', async () => {
  const ctx = await claimed();
  await returnVerification(ctx.expert.id, ctx.review, 'Thiếu phụ lục.');
  await request(ctx);
  await startVerification(ctx.expert.id, ctx.review);
  await expectError(send(ctx, ctx.requester, message('Gửi vào lần 1', 1)), CLOSED, 409);
  await expect(send(ctx, ctx.requester, message('Gửi vào lần 2', 2))).resolves.toMatchObject({ message: { attempt: 2 } });
});

test('UTCID07: people outside the verification cannot send messages', async () => {
  const ctx = await claimed();
  const stranger = await personal();
  await expectError(send(ctx, stranger.owner, message('Xin chào')), 'Không tìm thấy cuộc trò chuyện.', 404);
  expect((await messagesOf(ctx.contract._id)).length).toBe(0);
});
