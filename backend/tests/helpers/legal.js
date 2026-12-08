// Shared setup for the legal source test cases (LEG-01 to LEG-15, LEGAL-01 to LEGAL-03).
// Legal texts are plain TXT files built from article lists; file storage is an in-memory fake,
// the embedding queue and the AI embedding model are fakes. Parsing, checks and history are real.
jest.mock('../../dist/services/contract/storage.service', () => {
  const files = new Map();
  return {
    ...jest.requireActual('../../dist/services/contract/storage.service'),
    files,
    uploadPrivateFile: jest.fn(async (buffer, folder, name) => {
      const key = `${folder}/${files.size + 1}-${name}`;
      files.set(key, Buffer.from(buffer));
      return { key, resourceType: 'raw', deliveryType: 'private', format: String(name).split('.').pop() };
    }),
    deleteContractFile: jest.fn(async (file) => { files.delete(file.key); }),
    downloadContractFile: jest.fn(async (file) => files.get(file.key)),
    createFileDownloadLink: jest.fn((file) => ({ url: `https://files.test/${file.key}?signature=test`, expiresAt: new Date(Date.now() + 300000) })),
  };
});
jest.mock('../../dist/services/legal/legalIngestionWorker.service', () => ({
  ...jest.requireActual('../../dist/services/legal/legalIngestionWorker.service'),
  queueLegalIngestion: jest.fn(async () => undefined),
  isLegalIngestionJobAlive: jest.fn(async () => false),
}));
jest.mock('../../dist/services/ai/llm.service', () => ({
  ...jest.requireActual('../../dist/services/ai/llm.service'),
  isLlmConfigured: true,
  embedTexts: jest.fn(),
}));
const members = require('./invitations');
const mongoose = require('mongoose');
const storage = require('../../dist/services/contract/storage.service');
const worker = require('../../dist/services/legal/legalIngestionWorker.service');
const llm = require('../../dist/services/ai/llm.service');
const { LegalSourceModel } = require('../../dist/models/legalSource.model');
const { LegalKnowledgeChunkModel, EMBEDDING_DIMENSIONS } = require('../../dist/models/legalKnowledgeChunk.model');
const { AuditEventModel } = require('../../dist/models/auditEvent.model');
const { LEGAL_EMBEDDING_MODEL } = require('../../dist/services/legal/legalKnowledgeIngest.service');
const { seedDefaultContractProfiles } = require('../../dist/services/contract/contractProfile.service');
const legal = require('../../dist/services/legal/legalSource.service');
const content = require('../../dist/services/legal/legalSourceContent.service');
const history = require('../../dist/services/legal/legalSourceHistory.service');

async function start() {
  await members.start();
  await seedDefaultContractProfiles();
  await Promise.all([LegalSourceModel.init(), LegalKnowledgeChunkModel.init(), AuditEventModel.init()]);
}

let sequence = 0;
/** The Manager who manages the legal library. */
async function manager() {
  const user = await members.account('manager', undefined, { name: 'Quản lý Pháp lý' });
  return { user, actor: { id: user.id, role: 'manager' } };
}
const ARTICLES = [
  ['Phạm vi điều chỉnh', 'Luật này quy định về việc thử nghiệm hệ thống rà soát hợp đồng.'],
  ['Đối tượng áp dụng', 'Luật này áp dụng đối với doanh nghiệp và cá nhân sử dụng dịch vụ.'],
  ['Giao kết hợp đồng', 'Hợp đồng được giao kết bằng văn bản và có chữ ký của các bên.'],
];
/** The text of a law: `articles` is a list of [title, body] numbered from `from`. */
function lawText({ number = '99/2026/QH15', articles = ARTICLES, from = 1, title = 'LUẬT THỬ NGHIỆM' } = {}) {
  return ['QUỐC HỘI', ...(number ? [`Số: ${number}`] : []), title, 'Chương I', 'QUY ĐỊNH CHUNG',
    ...articles.flatMap(([heading, body], i) => [`Điều ${from + i}. ${heading}`, body])].join('\n');
}
/** A legal TXT file. */
const txt = (text, name = `luat-${++sequence}.txt`) => ({ buffer: Buffer.from(text, 'utf8'), mimeType: 'text/plain', name });
const OFFICIAL = { publisher: 'national_database', url: 'https://vbpl.vn/van-ban/99-2026-qh15' };
/** Create-form values; the code is unique unless given. */
const sourceInput = (fields = {}) => ({
  code: `test_law_${++sequence}`, title: 'Luật Thử nghiệm', documentNumber: '99/2026/QH15', sourceType: 'law', status: 'in_force',
  citationLabel: 'LTN 2026', origin: OFFICIAL, textKind: 'original', ...fields,
});
/** A stored legal source created from a law text. */
async function created(actor, { input = {}, text = lawText({ title: `LUẬT THỬ NGHIỆM SỐ ${++sequence}` }), file } = {}) {
  return legal.createLegalSource({ input: sourceInput(input), file: file ?? txt(text), actor });
}
/** Marks every chunk of a source as embedded with the current model. */
const embedAll = (sourceId) =>
  LegalKnowledgeChunkModel.updateMany({ legalSourceId: sourceId }, { $set: { embedding: Array(EMBEDDING_DIMENSIONS).fill(0.01), embeddingModel: LEGAL_EMBEDDING_MODEL } });
const chunksOf = (sourceId) => LegalKnowledgeChunkModel.find({ legalSourceId: sourceId }).select('+embedding').sort({ order: 1 }).lean();
/** The history events of a source, oldest first, as the history list shows them. */
const eventsOf = async (sourceId) =>
  (await history.listLegalSourceHistory(String(sourceId), { page: 1, limit: 100 })).items.reverse();
async function expectError(pending, message, status) {
  const result = await Promise.resolve(pending).catch((error) => error);
  expect(result).toMatchObject({ message, statusCode: status });
  return result;
}
const missingId = () => new mongoose.Types.ObjectId().toString();

module.exports = {
  ...members, ...legal, ...content, ...history, start, mongoose, storage, worker, llm, manager, lawText, txt, sourceInput, created,
  embedAll, chunksOf, eventsOf, expectError, missingId, ARTICLES, OFFICIAL, LEGAL_EMBEDDING_MODEL, EMBEDDING_DIMENSIONS,
  LegalSourceModel, LegalKnowledgeChunkModel, AuditEventModel,
};
