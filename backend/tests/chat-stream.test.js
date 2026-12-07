// Unit test cases for CHAT-02 streamAboutContract (UTCID01–UTCID10 in the test-case sheet).
const {
  start, stop, chatContract, personal, expectError, llm, searchLegalChunks, resetFakes, key, messagesOf, runsOf, streamOf,
  laborArticle, CHUNK_ID, periodById, PERSON,
} = require('./helpers/chat');
const { streamAboutContract } = require('../dist/services/analysis/chat.service');

beforeAll(start);
afterAll(stop);
beforeEach(resetFakes);
/** Streams an answer and collects the tokens sent to the browser. */
async function stream(ctx, message, { idempotencyKey = key(), signal, space = ctx.space } = {}) {
  const tokens = [];
  const result = await streamAboutContract(space.id, space.owner.id, ctx.contract.id, message, (token) => tokens.push(token), idempotencyKey, signal);
  return { result, tokens };
}
const streamError = (ctx, message, options) => stream(ctx, message, options).catch((error) => error);

test('UTCID01: the answer is streamed token by token and saved with one chat unit', async () => {
  const ctx = await chatContract();
  llm.generateTextStream.mockImplementation(streamOf('Lương ', '15.000.000 đồng ', 'mỗi tháng.'));
  const { result, tokens } = await stream(ctx, 'Lương bao nhiêu?');
  expect(tokens).toEqual(['Lương ', '15.000.000 đồng ', 'mỗi tháng.']);
  expect(result).toMatchObject({ reply: 'Lương 15.000.000 đồng mỗi tháng.', replayed: false, legalRetrievalStatus: 'ok' });
  expect(await periodById(ctx.plan)).toMatchObject({ chatUsed: 1, chatReserved: 0 });
  expect((await messagesOf(ctx)).map((message) => message.role)).toEqual(['user', 'assistant']);
});

test('UTCID02: a personal-data placeholder split across tokens is shown masked, never as the real name', async () => {
  const ctx = await chatContract();
  llm.generateTextStream.mockImplementation(streamOf('Người lao động là [PER', 'SON_1], lương 15 triệu.'));
  const { result, tokens } = await stream(ctx, 'Ai là người lao động?');
  expect(tokens.join('')).toBe('Người lao động là Cá nhân 1, lương 15 triệu.');
  expect(tokens.join('')).not.toContain(PERSON);
  expect(result.reply).toBe('Người lao động là Cá nhân 1, lương 15 triệu.');
  expect((await messagesOf(ctx))[1].content).toBe('Người lao động là [PERSON_1], lương 15 triệu.');
});

test('UTCID03: legal sources found for the question are returned with the answer', async () => {
  const ctx = await chatContract();
  searchLegalChunks.mockResolvedValue(laborArticle());
  llm.generateTextStream.mockImplementation(streamOf('Theo Điều 97 BLLĐ 2019.'));
  const { result } = await stream(ctx, 'Luật nói gì về trả lương?');
  expect(result.legalSources).toEqual([expect.objectContaining({ legalKnowledgeChunkId: CHUNK_ID, articleRef: 'Điều 97' })]);
  expect((await messagesOf(ctx))[1].legalSources).toHaveLength(1);
});

test('UTCID04: the same request key sends the saved answer as one token without calling the AI', async () => {
  const ctx = await chatContract();
  llm.generateTextStream.mockImplementation(streamOf('Lương ', '15 triệu.'));
  const requestKey = key();
  const first = await stream(ctx, 'Lương bao nhiêu?', { idempotencyKey: requestKey });
  const again = await stream(ctx, 'Lương bao nhiêu?', { idempotencyKey: requestKey });
  expect(again.tokens).toEqual(['Lương 15 triệu.']);
  expect(again.result).toMatchObject({ replayed: true, runId: first.result.runId });
  expect(llm.generateTextStream).toHaveBeenCalledTimes(1);
  expect((await periodById(ctx.plan)).chatUsed).toBe(1);
});

test('UTCID05: an empty answer from the AI fails and returns the unit', async () => {
  const ctx = await chatContract();
  llm.generateTextStream.mockImplementation(streamOf());
  await expectError(stream(ctx, 'Lương bao nhiêu?'), 'AI không trả về kết quả. Vui lòng thử lại.', 500);
  expect(await periodById(ctx.plan)).toMatchObject({ chatUsed: 0, chatReserved: 0 });
  expect(await messagesOf(ctx)).toEqual([]);
});

test('UTCID06: a stream that breaks midway returns the unit and saves nothing', async () => {
  const ctx = await chatContract();
  llm.generateTextStream.mockImplementation(async function* broken() {
    yield 'Lương ';
    throw new Error('AI stream interrupted');
  });
  const error = await streamError(ctx, 'Lương bao nhiêu?');
  expect(error.message).toBe('AI stream interrupted');
  expect(await periodById(ctx.plan)).toMatchObject({ chatUsed: 0, chatReserved: 0 });
  expect(await messagesOf(ctx)).toEqual([]);
});

test('UTCID07: closing the browser during the stream cancels it and returns the unit', async () => {
  const ctx = await chatContract();
  const controller = new AbortController();
  llm.generateTextStream.mockImplementation(async function* closed() {
    yield 'Lương ';
    controller.abort();
    yield '15 triệu.';
  });
  const error = await streamError(ctx, 'Lương bao nhiêu?', { signal: controller.signal });
  expect(error.name).toBe('AbortError');
  expect((await runsOf(ctx)).map((run) => run.status)).toEqual(['failed']);
  expect(await periodById(ctx.plan)).toMatchObject({ chatUsed: 0, chatReserved: 0 });
  expect(await messagesOf(ctx)).toEqual([]);
});

test('UTCID08: a request already cancelled before it starts reserves no unit', async () => {
  const ctx = await chatContract();
  const controller = new AbortController();
  controller.abort();
  const error = await streamError(ctx, 'Lương bao nhiêu?', { signal: controller.signal });
  expect(error.name).toBe('AbortError');
  expect(await runsOf(ctx)).toEqual([]);
  expect(llm.generateTextStream).not.toHaveBeenCalled();
});

test('UTCID09: without chat units left the question is rejected before the AI is called', async () => {
  const ctx = await chatContract({ period: { chatUsed: 200 } });
  await expectError(
    stream(ctx, 'Lương bao nhiêu?'),
    'Không đủ lượt trò chuyện với AI. Cần 1 lượt, còn 0 lượt trong kỳ. Vui lòng mua thêm lượt, nâng cấp gói hoặc chờ kỳ tiếp theo.', 403,
  );
  expect(llm.generateTextStream).not.toHaveBeenCalled();
});

test('UTCID10: contracts of another account or not split into clauses are rejected', async () => {
  const ctx = await chatContract();
  const stranger = await personal();
  await expectError(stream(ctx, 'Lương?', { space: stranger }), 'Không tìm thấy hợp đồng.', 404);
  const pending = await chatContract({ version: { segmentationStatus: 'failed' } });
  await expectError(stream(pending, 'Lương?'), 'Hợp đồng chưa được tách điều khoản.', 400);
});
