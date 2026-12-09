// Shared setup for the contract drafting test cases (DRF-01 to DRF-20). The AI model, file
// storage and DOCX page counting are fakes; drafts, built-in templates and drafting units are real.
jest.mock('../../dist/services/ai/llm.service', () => ({
  ...jest.requireActual('../../dist/services/ai/llm.service'),
  isLlmConfigured: true,
  generateJson: jest.fn(),
}));
jest.mock('../../dist/services/contract/storage.service', () => ({
  ...jest.requireActual('../../dist/services/contract/storage.service'),
  uploadContractFile: jest.fn(async (_buffer, orgId, name) => ({ key: `contracts/${orgId}/${name}`, resourceType: 'raw', deliveryType: 'private', format: 'docx' })),
  deleteContractFile: jest.fn(async () => undefined),
}));
jest.mock('../../dist/services/contract/documentPageCount.service', () => ({
  ...jest.requireActual('../../dist/services/contract/documentPageCount.service'),
  countDocxPages: jest.fn(async () => 6),
}));
const members = require('./invitations');
const mongoose = require('mongoose');
const llm = require('../../dist/services/ai/llm.service');
const storage = require('../../dist/services/contract/storage.service');
const { PlanModel, SubscriptionPeriodModel, UsageRunModel } = require('../../dist/models/subscription.model');
const { activatePaidSubscription } = require('../../dist/services/billing/subscription.service');
const { ContractDraftModel } = require('../../dist/models/contractDraft.model');
const { DraftAssistantProposalModel } = require('../../dist/models/draftAssistantProposal.model');
const { ContractModel } = require('../../dist/models/contract.model');
const { ContractVersionModel } = require('../../dist/models/contractVersion.model');
const { CONTRACT_TEMPLATES } = require('../../dist/services/drafting/templates');
const { studioBlocks } = require('../../dist/services/drafting/studioChanges');
const drafts = require('../../dist/services/drafting/contractDraft.service');
const { sampleText } = require('./draftSamples');

let sequence = 0;
async function start() {
  await members.start();
  await Promise.all([ContractDraftModel.init(), DraftAssistantProposalModel.init()]);
}

/** The access token payload of an account in a workspace, as the services receive it. */
const actorOf = (user, orgId) => ({ sub: user.id, role: user.roleCode, ...(orgId ? { orgId: String(orgId) } : {}) });
/** A company on the Business Starter plan (50 drafting units) with its Owner and a Staff member. */
async function business({ plan = 'business_starter', name = 'Công ty TNHH Minh Tâm' } = {}) {
  const { company, owner } = await members.ownerWithCompany(name);
  await members.OrganizationModel.updateOne({ _id: company._id }, { $set: { taxCode: '0312345678', address: '12 Lê Lợi, Quận 1, TP. Hồ Chí Minh' } });
  if (plan) {
    const record = await PlanModel.findOne({ code: plan });
    await activatePaidSubscription({ orgId: company.id, planCode: plan, action: 'purchase', amount: record.price, paymentReference: `drafting-${++sequence}` });
  }
  const staff = await members.account('staff', company._id, { name: 'Lê Thị Nhân Viên' });
  return { company, owner, staff, ownerActor: actorOf(owner, company._id), staffActor: actorOf(staff, company._id) };
}
/** A personal account (Free plan, 3 drafting units). */
async function personal() {
  const user = await members.account('user', undefined, { name: 'Phạm Cá Nhân' });
  return { user, actor: actorOf(user) };
}

/** Valid values for every required field of a built-in template. */
function values(code) {
  const template = CONTRACT_TEMPLATES.find((item) => item.code === code);
  const input = Object.fromEntries(template.fields.filter((field) => field.required).map((field) => [field.key,
    field.kind === 'items' ? JSON.stringify([{ name: 'Máy tính', unit: 'cái', quantity: '1', unitPrice: '30000000' }])
      : field.kind === 'date' ? (field.key === 'partnerBirthDate' ? '1990-01-01' : '2026-10-25')
        : field.kind === 'number' ? '30000000'
          : field.kind === 'select' ? field.options[0].value
            : field.key === 'partnerName' ? 'Nguyễn Văn Kiểm Thử'
              : field.key === 'partnerIdentifier' ? '012345678901'
                : field.key === 'partnerAddress' ? '123 Đường Riêng, Hà Nội' : sampleText(field.key, 'Thông tin kiểm thử'),
  ]).concat(template.fields.some((field) => field.key === 'endDate') ? [['endDate', '2027-10-25']] : []));
  if (code === 'housing_purchase') input.transactionStage = 'purchase';
  return input;
}
const partyOf = (code, personalAccount = false) =>
  require('../../dist/services/drafting/templatePolicy').accountTemplate(code, personalAccount).parties[0].code;
/** Creates a draft through the service. `studio` opens it in the studio editor. */
const createDraft = (actor, { code = 'service', input = values(code), studio = false, title = 'Hợp đồng dịch vụ kiểm thử', ourParty } = {}) =>
  drafts.createDraft(actor, {
    templateCode: code, title, ourParty: ourParty ?? partyOf(code, actor.role === 'user'), input, ...(studio ? { editorMode: 'studio' } : {}),
  });
/** Fake AI answer for draft generation: one addition per template section. */
function generatedSections() {
  llm.generateJson.mockImplementation(async (prompt) => ({
    sections: JSON.parse(prompt.match(/TEMPLATE: (.*)\nDATA:/)[1]).map((section) => ({
      key: section.key, addition: 'Các bên phối hợp thực hiện và thông báo bằng văn bản khi phát sinh vướng mắc trong quá trình thực hiện hợp đồng.',
    })),
    notes: ['Kiểm tra nội dung trước khi ký.'],
    issues: [],
  }));
}
/** A draft with generated content (over 200 characters), ready to be completed. */
async function generated(actor, options) {
  generatedSections();
  const draft = await createDraft(actor, options);
  return drafts.generateDraft(actor, draft.id, draft.revision);
}
/** A completed (approved) draft. */
async function approved(actor, options) {
  const draft = await generated(actor, options);
  return drafts.decideDraft(actor, draft.id, draft.revision, 'approve', '');
}
/** The editable text blocks of a studio draft. */
const blocksOf = (draft) => studioBlocks(draft.document, draft.template);
const stored = (draft) => ContractDraftModel.findById(draft.id).lean();
const draftingUsed = async (orgId) => (await SubscriptionPeriodModel.findOne({ orgId, 'plan.price': { $gt: 0 } }).lean())?.draftingUsed;
const missingId = () => new mongoose.Types.ObjectId().toString();
/** Expects an AppError with this message and status. */
async function expectError(pending, message, status) {
  const result = await Promise.resolve(pending).catch((error) => error);
  expect(result).toMatchObject({ message, statusCode: status });
  return result;
}
/** An uploaded file as multer passes it. */
const upload = (originalname, content) => ({ originalname, buffer: Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8') });

module.exports = {
  ...members, ...drafts, service: drafts, createDraft, start, mongoose, llm, storage, actorOf, business, personal, values, partyOf,
  generatedSections, generated, approved, blocksOf, stored, draftingUsed, missingId, upload, expectError,
  PlanModel, SubscriptionPeriodModel, UsageRunModel, ContractDraftModel, DraftAssistantProposalModel, ContractModel, ContractVersionModel, CONTRACT_TEMPLATES,
};

/** Assistant helpers: a studio draft, its title block and a field block, and a request body. */
async function studioDraft(actor) {
  const draft = await createDraft(actor, { studio: true });
  const blocks = blocksOf(draft);
  return { draft, blocks, title: blocks.find((block) => block.text === 'HỢP ĐỒNG DỊCH VỤ'), field: blocks.find((block) => block.keys.includes('reference')) };
}
let requestSequence = 0;
const assistantInput = (draft, fields = {}) => ({
  revision: draft.revision, requestId: `request-${++requestSequence}-${Date.now()}`, message: 'Đổi tiêu đề hợp đồng',
  mode: 'edit', blockIds: [], references: [], legalSourceIds: [], ...fields,
});
/** Fake AI proposal. */
const aiProposes = (proposal) => llm.generateJson.mockResolvedValue({ message: 'Đã đề xuất chỉnh sửa.', fields: [], blocks: [], ...proposal });
module.exports.studioDraft = studioDraft;
module.exports.assistantInput = assistantInput;
module.exports.aiProposes = aiProposes;
Object.assign(module.exports, require('../../dist/services/drafting/studioAssistant.service'));
