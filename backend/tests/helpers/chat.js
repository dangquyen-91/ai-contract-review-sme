// Shared setup for the contract chat test cases (CHAT-01 to CHAT-03). Builds on the segmented
// contract helpers; the legal search and the AI model are replaced by fakes, while usage units,
// saved messages and the masking of personal data are real.
jest.mock('../../dist/services/legal/legalRetrieval.service', () => ({
  ...jest.requireActual('../../dist/services/legal/legalRetrieval.service'),
  searchLegalChunks: jest.fn(),
}));
const segmented = require('./segmented');
const { addPeriod, periodById } = require('./billing');
const { ChatMessageModel } = require('../../dist/models/chatMessage.model');
const { UsageRunModel } = require('../../dist/models/subscription.model');
const { searchLegalChunks } = require('../../dist/services/legal/legalRetrieval.service');

const { llm } = segmented;
llm.generateText = jest.fn();
llm.generateTextStream = jest.fn();

/** The contract's employee, written in the segmented contract text. */
const PERSON = 'Nguyễn Văn An';
const NO_SOURCES = { matches: [[]], status: 'ok' };

function resetFakes() {
  llm.generateText.mockReset();
  llm.generateTextStream.mockReset();
  searchLegalChunks.mockReset();
  searchLegalChunks.mockResolvedValue(NO_SOURCES);
}

/** A personal Pro account (200 chat questions) with a reviewed, segmented labor contract. */
async function chatContract({ period = {}, contract = {}, version = {} } = {}) {
  const ctx = await segmented.segmentedContract({ version });
  if (Object.keys(contract).length) await segmented.ContractModel.updateOne({ _id: ctx.contract._id }, { $set: contract });
  await segmented.completeReview(ctx);
  const plan = await addPeriod(ctx.space, 'personal_pro', period);
  return { ...ctx, plan };
}
const key = () => `chat-key-${Math.random().toString(36).slice(2)}`;
/** Saved messages of the version, decrypted (oldest first). */
const messagesOf = async (ctx) =>
  (await ChatMessageModel.find({ contractVersionId: ctx.version._id }).sort({ createdAt: 1, _id: 1 })).map((message) => message.toObject());
const runsOf = (ctx) => UsageRunModel.find({ orgId: ctx.space.id, kind: 'chat' }).lean();
/** The prompt the AI model received in its last call. */
const lastPrompt = (fake) => fake.mock.calls.at(-1)[0];
/** A fake streamed answer made of these tokens. */
const streamOf = (...tokens) =>
  async function* stream() {
    for (const token of tokens) yield token;
  };
/** A legal search that finds one article of the Labor Code. */
const CHUNK_ID = new segmented.mongoose.Types.ObjectId().toString();
const SOURCE_ID = new segmented.mongoose.Types.ObjectId().toString();
const laborArticle = () => ({
  matches: [[{
    chunkId: CHUNK_ID, citationLabel: 'BLLĐ 2019', sourceTitle: 'Bộ luật Lao động 2019', articleRef: 'Điều 97',
    chunkText: 'Người lao động được trả lương trực tiếp, đầy đủ, đúng hạn.', legalSourceId: SOURCE_ID, documentNumber: '45/2019/QH14',
  }]],
  status: 'ok',
  scope: 'profile',
});

module.exports = {
  ...segmented, addPeriod, periodById, ChatMessageModel, UsageRunModel, searchLegalChunks, PERSON, NO_SOURCES,
  CHUNK_ID, resetFakes, chatContract, key, messagesOf, runsOf, lastPrompt, streamOf, laborArticle,
};
