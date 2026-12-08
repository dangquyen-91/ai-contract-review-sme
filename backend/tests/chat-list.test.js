// Unit test cases for CHAT-03 listChatMessages (UTCID01–UTCID06 in the test-case sheet).
const {
  start, stop, chatContract, personal, expectError, addVersion, ChatMessageModel, mongoose,
} = require('./helpers/chat');
const { listChatMessages } = require('../dist/services/analysis/chat.service');

beforeAll(start);
afterAll(stop);
/** Stores messages on a version, one second apart, in the order given. */
const addMessages = (ctx, version, ...entries) => {
  const base = Date.now() - 60_000;
  return ChatMessageModel.insertMany(entries.map(([role, content], i) => ({
    contractVersionId: version._id, orgId: ctx.space.id, userId: ctx.space.owner._id, role, content, createdAt: new Date(base + i * 1000),
  })));
};
const list = (ctx, versionId) => listChatMessages(ctx.space.id, ctx.contract.id, versionId);

test('UTCID01: the history is listed oldest first with personal data in answers shown masked', async () => {
  const ctx = await chatContract();
  await addMessages(ctx, ctx.version,
    ['user', 'Nguyễn Văn An được trả lương khi nào?'],
    ['assistant', '[PERSON_1] được trả lương vào ngày 05 hằng tháng.'],
    ['user', 'Có được báo trước khi chấm dứt không?']);
  const messages = await list(ctx);
  expect(messages.map((message) => [message.role, message.content])).toEqual([
    ['user', 'Nguyễn Văn An được trả lương khi nào?'],
    ['assistant', 'Cá nhân 1 được trả lương vào ngày 05 hằng tháng.'],
    ['user', 'Có được báo trước khi chấm dứt không?'],
  ]);
});

test('UTCID02: without a version the history of the latest version is listed', async () => {
  const ctx = await chatContract();
  await addMessages(ctx, ctx.version, ['user', 'Câu hỏi về bản 1']);
  const second = await addVersion(ctx.contract, { segmentationStatus: 'completed' });
  await addMessages(ctx, second, ['user', 'Câu hỏi về bản 2']);
  expect((await list(ctx)).map((message) => message.content)).toEqual(['Câu hỏi về bản 2']);
});

test('UTCID03: the history of an earlier version is listed when that version is asked for', async () => {
  const ctx = await chatContract();
  await addMessages(ctx, ctx.version, ['user', 'Câu hỏi về bản 1'], ['assistant', 'Trả lời về bản 1']);
  await addVersion(ctx.contract);
  expect((await list(ctx, ctx.version.id)).map((message) => message.content)).toEqual(['Câu hỏi về bản 1', 'Trả lời về bản 1']);
});

test('UTCID04: a contract without chat has an empty history', async () => {
  const ctx = await chatContract();
  expect(await list(ctx)).toEqual([]);
});

test('UTCID05: a version that is not part of the contract is not found', async () => {
  const ctx = await chatContract();
  const other = await chatContract();
  await expectError(list(ctx, new mongoose.Types.ObjectId().toString()), 'Không tìm thấy phiên bản hợp đồng.', 404);
  await expectError(list(ctx, other.version.id), 'Không tìm thấy phiên bản hợp đồng.', 404);
});

test('UTCID06: a contract of another account is not found', async () => {
  const ctx = await chatContract();
  await addMessages(ctx, ctx.version, ['user', 'Câu hỏi riêng']);
  const stranger = await personal();
  await expectError(listChatMessages(stranger.id, ctx.contract.id), 'Không tìm thấy hợp đồng.', 404);
});
