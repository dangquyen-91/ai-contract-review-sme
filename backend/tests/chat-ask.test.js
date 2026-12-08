// Unit test cases for CHAT-01 askAboutContract (UTCID01–UTCID13 in the test-case sheet).
const {
  start, stop, chatContract, personal, expectError, llm, searchLegalChunks, resetFakes, key, messagesOf, runsOf, lastPrompt,
  laborArticle, CHUNK_ID, addFinding, periodById, ContractModel, ChatMessageModel, PERSON, mongoose,
} = require('./helpers/chat');
const { askAboutContract } = require('../dist/services/analysis/chat.service');

beforeAll(start);
afterAll(stop);
beforeEach(resetFakes);
const ask = (ctx, message, idempotencyKey = key()) =>
  askAboutContract(ctx.space.id, ctx.space.owner.id, ctx.contract.id, message, idempotencyKey);

test('UTCID01: a question is answered with one chat unit and both messages are saved', async () => {
  const ctx = await chatContract();
  llm.generateText.mockResolvedValue('Lương của [PERSON_1] được trả chậm nhất vào ngày 05 hằng tháng (Điều 2).');
  const answer = await ask(ctx, 'Khi nào tôi nhận lương?');
  expect(answer).toMatchObject({
    reply: 'Lương của Cá nhân 1 được trả chậm nhất vào ngày 05 hằng tháng (Điều 2).', replayed: false, legalSources: [], legalRetrievalStatus: 'ok',
  });
  expect(await periodById(ctx.plan)).toMatchObject({ chatUsed: 1, chatReserved: 0 });
  const saved = await messagesOf(ctx);
  expect(saved.map((message) => [message.role, message.content])).toEqual([
    ['user', 'Khi nào tôi nhận lương?'],
    ['assistant', 'Lương của [PERSON_1] được trả chậm nhất vào ngày 05 hằng tháng (Điều 2).'],
  ]);
});

test('UTCID02: the AI receives the clauses and the question with personal data masked', async () => {
  const ctx = await chatContract();
  llm.generateText.mockResolvedValue('Có.');
  await ask(ctx, `${PERSON} có được báo trước khi bị chấm dứt hợp đồng không?`);
  const prompt = lastPrompt(llm.generateText);
  expect(prompt).toContain('[clause 3] Điều 2');
  expect(prompt).toContain('User question: [PERSON_1] có được báo trước');
  expect(prompt).not.toContain(PERSON);
  expect(llm.generateText.mock.calls[0][1]).toContain('Answer in Vietnamese');
});

test('UTCID03: findings of the completed review are given to the AI, except findings the expert rejected', async () => {
  const ctx = await chatContract();
  await addFinding(ctx, { clauseIndex: 3, checkCode: 'CD-01', title: 'Chấm dứt không cần báo trước', problem: ['Trái thời hạn báo trước.'] });
  await addFinding(ctx, { clauseIndex: 2, title: 'Phát hiện đã bị bác bỏ', verification: { verdict: 'rejected', verifiedAt: new Date(), verifiedBy: ctx.space.owner._id } });
  llm.generateText.mockResolvedValue('Có rủi ro.');
  await ask(ctx, 'Hợp đồng có rủi ro gì?');
  const prompt = lastPrompt(llm.generateText);
  expect(prompt).toContain('(Chưa rõ ràng, clause 4) Chấm dứt không cần báo trước: Trái thời hạn báo trước.');
  expect(prompt).not.toContain('Phát hiện đã bị bác bỏ');
});

test('UTCID04: legal excerpts found for the question are cited and returned as sources', async () => {
  const ctx = await chatContract();
  searchLegalChunks.mockResolvedValue(laborArticle());
  llm.generateText.mockResolvedValue('Theo Điều 97 BLLĐ 2019, lương phải trả đúng hạn.');
  const answer = await ask(ctx, 'Luật quy định trả lương thế nào?');
  expect(searchLegalChunks).toHaveBeenCalledWith(['Luật quy định trả lương thế nào?'], 4, expect.objectContaining({ legalSourceCodes: ['labor_code_2019', 'decree_145_2020'] }));
  expect(lastPrompt(llm.generateText)).toContain('[L1] BLLĐ 2019, Điều 97');
  expect(answer.legalSources).toEqual([expect.objectContaining({ legalKnowledgeChunkId: CHUNK_ID, citationLabel: 'BLLĐ 2019', articleRef: 'Điều 97' })]);
  expect(answer.legalScope).toEqual({ searchScope: 'profile' });
});

test('UTCID05: without legal sources the status says so and no excerpt is sent', async () => {
  const ctx = await chatContract();
  searchLegalChunks.mockResolvedValue({ matches: [[]], status: 'no_sources', scope: 'none', missingSources: ['labor_code_2019'] });
  llm.generateText.mockResolvedValue('Kho pháp lý chưa có quy định phù hợp.');
  const answer = await ask(ctx, 'Luật nói gì về thử việc?');
  expect(answer).toMatchObject({ legalRetrievalStatus: 'no_sources', legalScope: { searchScope: 'none', missingSources: ['labor_code_2019'] } });
  expect(lastPrompt(llm.generateText)).not.toContain('Legal excerpts');
});

test('UTCID06: only the 10 latest messages of the conversation are sent as history', async () => {
  const ctx = await chatContract();
  const base = Date.now() - 60_000;
  await ChatMessageModel.insertMany(Array.from({ length: 12 }, (_, i) => ({
    contractVersionId: ctx.version._id, orgId: ctx.space.id, userId: ctx.space.owner._id,
    role: i % 2 ? 'assistant' : 'user', content: `Tin nhắn số ${i + 1}`, createdAt: new Date(base + i * 1000),
  })));
  llm.generateText.mockResolvedValue('Đã rõ.');
  await ask(ctx, 'Câu hỏi mới');
  const prompt = lastPrompt(llm.generateText);
  expect(prompt).not.toContain('Tin nhắn số 2\n');
  expect(prompt).toContain('User: Tin nhắn số 3\n');
  expect(prompt).toContain('Assistant: Tin nhắn số 12\n');
});

test('UTCID07: the same request key replays the saved answer without a second AI call or unit', async () => {
  const ctx = await chatContract();
  llm.generateText.mockResolvedValue('Lương 15 triệu đồng.');
  const requestKey = key();
  const first = await ask(ctx, 'Lương bao nhiêu?', requestKey);
  const again = await ask(ctx, 'Lương bao nhiêu?', requestKey);
  expect(again).toMatchObject({ reply: 'Lương 15 triệu đồng.', replayed: true, runId: first.runId });
  expect(llm.generateText).toHaveBeenCalledTimes(1);
  expect((await periodById(ctx.plan)).chatUsed).toBe(1);
  expect(await messagesOf(ctx)).toHaveLength(2);
});

test('UTCID08: the same request key with another question is rejected', async () => {
  const ctx = await chatContract();
  llm.generateText.mockResolvedValue('Có.');
  const requestKey = key();
  await ask(ctx, 'Câu hỏi thứ nhất', requestKey);
  await expectError(ask(ctx, 'Câu hỏi khác', requestKey), 'Mã yêu cầu đã được dùng cho thao tác khác. Vui lòng tải lại và thử lại.', 409);
});

test('UTCID09: a paid review spends its included chat before the plan quota', async () => {
  const ctx = await chatContract({ contract: { reviewChat: { allowance: 20, used: 19, reserved: 0 } } });
  llm.generateText.mockResolvedValue('Có.');
  await ask(ctx, 'Câu hỏi cuối của lượt đã mua');
  expect((await ContractModel.findById(ctx.contract._id).select('+reviewChat').lean()).reviewChat).toMatchObject({ used: 20, reserved: 0 });
  expect((await periodById(ctx.plan)).chatUsed).toBe(0);
  await ask(ctx, 'Câu hỏi dùng hạn mức gói');
  expect((await periodById(ctx.plan)).chatUsed).toBe(1);
});

test('UTCID10: the last chat question of the period is answered and the next one is rejected', async () => {
  const ctx = await chatContract({ period: { chatUsed: 199 } });
  llm.generateText.mockResolvedValue('Có.');
  await ask(ctx, 'Câu hỏi thứ 200');
  await expectError(
    ask(ctx, 'Câu hỏi thứ 201'),
    'Không đủ lượt trò chuyện với AI. Cần 1 lượt, còn 0 lượt trong kỳ. Vui lòng mua thêm lượt, nâng cấp gói hoặc chờ kỳ tiếp theo.', 403,
  );
  expect(llm.generateText).toHaveBeenCalledTimes(1);
});

test('UTCID11: when the AI fails the unit is returned and nothing is saved', async () => {
  const ctx = await chatContract();
  llm.generateText.mockRejectedValue(new Error('AI service unavailable'));
  await expect(ask(ctx, 'Lương bao nhiêu?')).rejects.toThrow('AI service unavailable');
  expect(await periodById(ctx.plan)).toMatchObject({ chatUsed: 0, chatReserved: 0 });
  expect(await messagesOf(ctx)).toEqual([]);
  expect((await runsOf(ctx)).map((run) => run.status)).toEqual(['failed']);
});

test('UTCID12: a contract that is not split into clauses cannot be asked about', async () => {
  const ctx = await chatContract({ version: { segmentationStatus: 'processing' } });
  await expectError(ask(ctx, 'Lương bao nhiêu?'), 'Hợp đồng chưa được tách điều khoản.', 400);
  expect(llm.generateText).not.toHaveBeenCalled();
});

test('UTCID13: contracts of another account or without a confirmed type are rejected', async () => {
  const ctx = await chatContract();
  const stranger = await personal();
  await expectError(askAboutContract(stranger.id, stranger.owner.id, ctx.contract.id, 'Lương?', key()), 'Không tìm thấy hợp đồng.', 404);
  await expectError(askAboutContract(ctx.space.id, ctx.space.owner.id, new mongoose.Types.ObjectId().toString(), 'Lương?', key()), 'Không tìm thấy hợp đồng.', 404);
  await ContractModel.updateOne({ _id: ctx.contract._id }, { $set: { type: null } });
  await expectError(ask(ctx, 'Lương?'), 'Vui lòng xác nhận loại hợp đồng trước khi rà soát.', 409);
});
