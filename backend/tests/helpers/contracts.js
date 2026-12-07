// Shared setup for the contract test cases (CON-01 to CON-14): the app over an in-memory
// MongoDB replica set. File storage, the extraction and classification queues and the AI
// model are replaced by in-memory fakes. Require this file first.
jest.mock('../../dist/services/contract/storage.service', () => ({
  ...jest.requireActual('../../dist/services/contract/storage.service'),
  uploadContractFile: jest.fn(async (_buffer, orgId, name) => ({
    key: `contracts/${orgId}/${name}`, resourceType: 'raw', deliveryType: 'private', format: String(name).split('.').pop(),
  })),
  deleteContractFile: jest.fn(async () => undefined),
  downloadContractFile: jest.fn(async () => Buffer.from('stored file')),
  createFileDownloadLink: jest.fn((file) => ({
    url: `https://files.test/${file.key}?signature=test`, expiresAt: new Date(Date.now() + 5 * 60 * 1000),
  })),
}));
jest.mock('../../dist/services/contract/extractionWorker.service', () => ({
  enqueueExtraction: jest.fn(async (versionId) => ({ id: `extract-${versionId}` })),
  waitForExtraction: jest.fn(async () => undefined),
  startExtractionWorker: jest.fn(),
}));
jest.mock('../../dist/config/queue', () => ({
  ...jest.requireActual('../../dist/config/queue'),
  createQueue: jest.fn(() => ({ name: 'test-queue' })),
  addJobWithTimeout: jest.fn(async (_queue, name, data) => ({ id: `${name}-job`, name, data })),
}));
jest.mock('../../dist/services/ai/llm.service', () => ({
  ...jest.requireActual('../../dist/services/ai/llm.service'),
  generateJson: jest.fn(),
}));

const members = require('./invitations');
const mongoose = require('mongoose');
const { ContractModel } = require('../../dist/models/contract.model');
const { ContractVersionModel } = require('../../dist/models/contractVersion.model');
const { ReviewModel } = require('../../dist/models/review.model');
const { seedDefaultContractProfiles } = require('../../dist/services/contract/contractProfile.service');
const { textSignature, TEXT_SIGNATURE_VERSION } = require('../../dist/utils/textFingerprint');
const storage = require('../../dist/services/contract/storage.service');
const extraction = require('../../dist/services/contract/extractionWorker.service');
const queue = require('../../dist/config/queue');
const llm = require('../../dist/services/ai/llm.service');

let sequence = 0;
async function start() {
  await members.start();
  await seedDefaultContractProfiles();
  await Promise.all([ContractModel.init(), ContractVersionModel.init(), ReviewModel.init()]);
}

/** A workspace: `id` is the organization ID, or the user ID of a personal account. */
async function business(name = 'Công ty Hợp Đồng') {
  const { company, owner } = await members.ownerWithCompany(name);
  return { id: company.id, owner, company, personal: false };
}
async function personal() {
  const owner = await members.account('user');
  return { id: owner.id, owner, personal: true };
}

const LABOR_TEXT = [
  'HỢP ĐỒNG LAO ĐỘNG',
  'Bên A: Công ty TNHH Minh Tâm, mã số thuế 0312345678.',
  'Bên B: Ông Nguyễn Văn An, CCCD 012345678901, số điện thoại 0901234567.',
  'Điều 1. Công việc: nhân viên kinh doanh tại TP. Hồ Chí Minh.',
  'Điều 2. Thời hạn hợp đồng: 12 tháng kể từ ngày 01/12/2026.',
  'Điều 3. Mức lương: 15.000.000 đồng mỗi tháng, trả vào ngày 05 hằng tháng.',
  'Điều 4. Thời giờ làm việc: 8 giờ mỗi ngày, 5 ngày mỗi tuần.',
].join('\n');

/** Stores a contract with one version whose text was already extracted. */
async function addContract(space, fields = {}) {
  const { text = LABOR_TEXT, pages = 2, fileName = 'hop-dong.pdf', mimeType = 'application/pdf', fileHash, version = {}, ...contract } = fields;
  const stored = await ContractModel.create({
    ownerType: space.personal ? 'personal' : 'organization',
    orgId: space.id,
    uploadedBy: space.owner._id,
    title: 'Hợp đồng lao động',
    type: 'labor',
    ourParty: space.personal ? 'employee' : 'employer',
    classification: { status: 'completed', outcome: 'supported', type: 'labor', source: 'user' },
    ...contract,
  });
  const first = await addVersion(stored, { text, pages, fileName, mimeType, fileHash, ...version });
  return { contract: stored, version: first };
}
/** Adds the next version of a contract, with extracted text. */
async function addVersion(contract, { text = LABOR_TEXT, pages = 2, fileName = 'hop-dong.pdf', mimeType = 'application/pdf', fileHash, ...fields } = {}) {
  const latest = await ContractVersionModel.findOne({ contractId: contract._id }).sort({ versionNumber: -1 }).lean();
  return ContractVersionModel.create({
    contractId: contract._id,
    versionNumber: (latest?.versionNumber ?? 0) + 1,
    createdBy: contract.uploadedBy,
    fileKey: `contracts/${contract.orgId}/${fileName}`, fileResourceType: 'raw', fileDeliveryType: 'private', fileFormat: fileName.split('.').pop(),
    fileName, mimeType,
    fileHash: fileHash ?? `hash-${++sequence}`,
    extractionStatus: 'completed',
    extractedText: text,
    textSignature: textSignature(text),
    textSignatureVersion: TEXT_SIGNATURE_VERSION,
    extractionQuality: { method: 'text_layer', pageCount: pages, ocrPageCount: 0, lowConfidence: false },
    ...fields,
  });
}
/** A review that holds the contract while it runs. */
const runningReview = (space, contract, version) =>
  ReviewModel.create({
    orgId: space.id, contractId: contract._id, versionId: version._id, requestedBy: space.owner._id,
    idempotencyKey: `review-${++sequence}`, usageRunId: new mongoose.Types.ObjectId(), status: 'running', activeLock: true,
  });
const completedReview = (space, contract, version) =>
  ReviewModel.create({
    orgId: space.id, contractId: contract._id, versionId: version._id, requestedBy: space.owner._id,
    idempotencyKey: `review-${++sequence}`, usageRunId: new mongoose.Types.ObjectId(), status: 'completed',
  });

const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF');
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70]);
/** Uploads a file through the API as the workspace owner. */
function upload(space, { name = 'hop-dong-dich-vu.pdf', type = 'application/pdf', buffer = PDF, fields = {}, path = '/contracts', user = space.owner } = {}) {
  const pending = members.call('post', path, user).set('Prefer', 'respond-async');
  for (const [key, value] of Object.entries(fields)) pending.field(key, value);
  return pending.attach('file', buffer, { filename: name, contentType: type });
}

/** Expects an AppError (service call) or HTTP error (API call) with this message and status. */
async function expectError(pending, message, status) {
  const result = await Promise.resolve(pending).catch((error) => error);
  if (result && typeof result.status === 'number' && result.body) {
    expect(result.status).toBe(status);
    expect(result.body.error?.message).toBe(message);
  } else {
    expect(result).toMatchObject({ message, statusCode: status });
  }
  return result;
}

const missingId = () => new mongoose.Types.ObjectId().toString();

module.exports = {
  ...members, start, business, personal, addContract, addVersion, runningReview, completedReview, upload, expectError,
  missingId, LABOR_TEXT, PDF, JPEG, storage, extraction, queue, llm,
  ContractModel, ContractVersionModel, ReviewModel,
};
