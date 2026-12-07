// Unit test cases for EXP-12 listExpertMessages (UTCID01–UTCID08 in the test-case sheet).
const {
  start, stop, reviewed, requested, claimed, expert, personal, expectError, actorOf, message, request, startVerification,
  returnVerification,
} = require('./helpers/experts');
const { listExpertMessages, sendExpertMessage } = require('../dist/services/review/expertChat.service');

beforeAll(start);
afterAll(stop);
const query = (fields = {}) => ({ limit: 30, ...fields });
const requesterOf = (ctx) => actorOf(ctx.requester);
const expertOf = (ctx) => actorOf(ctx.expert);
const list = (ctx, actor, fields) => listExpertMessages(actor, ctx.review, query(fields));
/** Sends messages alternately from the requester and the expert. */
async function talk(ctx, count, attempt = 1) {
  for (let i = 1; i <= count; i++)
    await sendExpertMessage(i % 2 ? requesterOf(ctx) : expertOf(ctx), ctx.review, message(`Tin nhắn ${i}`, attempt));
}
const contents = (page) => page.items.map((item) => item.content);

test('UTCID01: both sides see the conversation oldest first with sender names while it is open', async () => {
  const ctx = await claimed();
  await talk(ctx, 2);
  for (const actor of [requesterOf(ctx), expertOf(ctx)]) {
    const page = await list(ctx, actor);
    expect(page).toMatchObject({ attempt: 1, status: 'in_progress', canSend: true, hasMore: false });
    expect(page.items.map((item) => [item.content, item.senderType, item.senderName])).toEqual([
      ['Tin nhắn 1', 'requester', ctx.requester.name], ['Tin nhắn 2', 'expert', ctx.expert.name],
    ]);
  }
});

test('UTCID02: a page holds the latest messages and the before cursor gives older ones', async () => {
  const ctx = await claimed();
  await talk(ctx, 5);
  const latest = await list(ctx, requesterOf(ctx), { limit: 2 });
  expect(contents(latest)).toEqual(['Tin nhắn 4', 'Tin nhắn 5']);
  expect(latest.hasMore).toBe(true);
  const older = await list(ctx, requesterOf(ctx), { limit: 2, before: latest.nextBefore });
  expect(contents(older)).toEqual(['Tin nhắn 2', 'Tin nhắn 3']);
});

test('UTCID03: the after cursor gives the messages that came later', async () => {
  const ctx = await claimed();
  await talk(ctx, 4);
  const first = await list(ctx, expertOf(ctx), { limit: 2, before: (await list(ctx, expertOf(ctx), { limit: 2 })).nextBefore });
  const newer = await list(ctx, expertOf(ctx), { after: first.nextAfter });
  expect(contents(newer)).toEqual(['Tin nhắn 3', 'Tin nhắn 4']);
});

test('UTCID04: a cursor of another conversation is rejected', async () => {
  const ctx = await claimed();
  const other = await claimed();
  await talk(other, 1);
  const cursor = (await list(other, requesterOf(other))).nextBefore;
  await expectError(list(ctx, requesterOf(ctx), { before: cursor }), 'Con trỏ tin nhắn không thuộc cuộc trò chuyện này.', 400);
});

test('UTCID05: the conversation of an earlier attempt can be read but no longer answered', async () => {
  const ctx = await claimed();
  await talk(ctx, 1);
  await returnVerification(ctx.expert.id, ctx.review, 'Thiếu phụ lục.');
  await request(ctx);
  await startVerification(ctx.expert.id, ctx.review);
  const old = await list(ctx, requesterOf(ctx), { attempt: 1 });
  expect(old).toMatchObject({ attempt: 1, status: 'returned', canSend: false });
  expect(contents(old)).toEqual(['Tin nhắn 1']);
  expect(await list(ctx, requesterOf(ctx))).toMatchObject({ attempt: 2, canSend: true, items: [] });
});

test('UTCID06: a waiting request has an empty conversation that cannot be used yet', async () => {
  const ctx = await requested();
  expect(await list(ctx, requesterOf(ctx))).toMatchObject({ status: 'requested', canSend: false, items: [], nextBefore: null });
});

test('UTCID07: people outside the verification cannot read the conversation', async () => {
  const MISSING = 'Không tìm thấy cuộc trò chuyện.';
  const ctx = await claimed();
  const stranger = await personal();
  await expectError(list(ctx, actorOf(stranger.owner)), MISSING, 404);
  await expectError(list(ctx, actorOf(await expert())), MISSING, 404);
  await expectError(list(ctx, requesterOf(ctx), { attempt: 5 }), MISSING, 404);
});

test('UTCID08: a review never sent to verification has no conversation', async () => {
  const ctx = await reviewed();
  await expectError(list(ctx, actorOf(ctx.requester)), 'Không tìm thấy cuộc trò chuyện.', 404);
});
