import { publishedAccountTemplate, publishedAccountTemplates } from './managedTemplates.service';
import { inputErrors } from './draftInputRules';
import { migrateTemplateInput } from './draftTemplateMigration';
import mongoose, { FilterQuery, InferSchemaType } from 'mongoose';
import { randomBytes } from 'crypto';
import { z } from 'zod';
import { AppError } from '../../errors/AppError';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { ContractDraftModel } from '../../models/contractDraft.model';
import { OrganizationModel } from '../../models/organization.model';
import { UserModel } from '../../models/user.model';
import { ContractModel } from '../../models/contract.model';
import { ContractVersionModel } from '../../models/contractVersion.model';
import { AccessTokenPayload } from '../../middlewares/auth.middleware';
import { DraftImportInput, DraftInput, updateDraftSchema } from '../../validations/contractDraft.validation';
import { ContractTemplate, getTemplate, TemplateCode } from './templates';
import { generateDraftContent } from './generation.service';
import { createDraftDocx } from './docx.service';
import { deleteContractFile, uploadContractFile } from '../contract/storage.service';
import { countDocxPages } from '../contract/documentPageCount.service';
import { fileHashOf } from '../contract/contractVersion.service';
import { reserveUsage, finishUsage } from '../billing/usage.service';
import { draftingError } from './draftingErrors';
import { buildStudioTemplate, importedStudioDocument, legacyStudioDocument } from './studioTemplate';
import { readUploadText } from './uploadText.service';
import { isUploadedDraft, linkedFieldKeys, missingPlacedFields } from './draftFieldRules';
import { fieldFormatError } from './draftFieldFormats';
import { readDocxContent, type DocxContent, type DraftSnapshot } from './docxImport.service';
import { DRAFT_IMPORT_MAX_BYTES } from '../../config/draftImport';
import { normalizeStudioDocument, studioInput, studioText, type StudioDocument } from './studioDocument';
import { createStudioDocx } from './studioDocx.service';
import { validateStudioLaws } from './studioLegalSources.service';
import { findMembership } from '../identity/account.service';

type Draft = InferSchemaType<typeof ContractDraftModel.schema>;
const lockLifetime = 120_000;
const draftPageSize = 20;
const unlocked = () => ({ $or: [{ generationStartedAt: null }, { generationStartedAt: { $lte: new Date(Date.now() - lockLifetime) } }] });

export async function requireDraftAccess(actor: AccessTokenPayload) {
  if (!['owner', 'staff', 'user'].includes(actor.role) || (!actor.orgId && actor.role !== 'user')) throw AppError.forbidden('Bạn không có quyền soạn hợp đồng.');
  const [member, membership] = await Promise.all([
    UserModel.findOne({ _id: actor.sub, isActive: true, platformRole: null }),
    actor.orgId ? findMembership(actor.sub, actor.orgId) : null,
  ]);
  if (!member || (actor.orgId && membership?.role !== actor.role)) throw AppError.forbidden('Quyền truy cập tổ chức đã thay đổi.');
  if (!actor.orgId) return { name: member.name, taxCode: '', address: '' };
  const organization = await OrganizationModel.findById(actor.orgId);
  if (!organization) throw AppError.forbidden('Không gian làm việc không phù hợp với tài khoản.');
  return organization;
}
export function scope(actor: AccessTokenPayload, id?: string): FilterQuery<Draft> {
  return { orgId: actor.orgId ?? null, deletedAt: null, ...(id ? { _id: id } : {}), ...(actor.role !== 'owner' ? { createdBy: actor.sub } : {}) };
}
/** AI field recognition runs allowed per draft: the first that fills something uses a unit, the rest are free. */
export const RECOGNITION_RUN_LIMIT = 5;
function view(draft: InstanceType<typeof ContractDraftModel>) {
  return {
    ...draftSummary(draft), templateVersion: draft.templateVersion,
    template: JSON.parse(draft.templateJson),
    ourParty: draft.ourParty, input: JSON.parse(draft.inputJson), organization: JSON.parse(draft.organizationJson),
    uploaded: isUploadedDraft(draft),
    recognition: { charged: Boolean(draft.recognitionCharged), remaining: Math.max(0, RECOGNITION_RUN_LIMIT - (draft.recognitionRuns ?? 0)) },
    content: draft.content,
    legalSourceIds: (draft.legalSourceIds ?? []).map(String),
    document: draft.documentJson ? JSON.parse(draft.documentJson) : null,
    createdAt: draft.createdAt,
    notes: JSON.parse(draft.notes || '[]'), decisionNote: draft.decisionNote,
    generatedAt: draft.generatedAt, generatedByModel: draft.generatedByModel,
    generationStartedAt: draft.generationStartedAt,
    approvedAt: draft.approvedAt,
  };
}
function validateInput(code: TemplateCode, input: Record<string, string>, ourParty: string, complete = false, template: ContractTemplate = getTemplate(code)) {
  if (!template.parties.some(party => party.code === ourParty)) throw AppError.badRequest('Vai trò giao kết hợp đồng không hợp lệ.');
  const errors = inputErrors(code, input, complete, template);
  if (errors.length) throw AppError.badRequest(errors.join('. '));
}
export async function findDraft(actor: AccessTokenPayload, id: string) {
  const draft = await ContractDraftModel.findOne(scope(actor, id));
  if (!draft) throw AppError.notFound('Không tìm thấy bản nháp hợp đồng.');
  return draft;
}
function requireDraftApprover(actor: AccessTokenPayload) {
  if (!['owner', 'user'].includes(actor.role)) throw AppError.forbidden('Chỉ chủ tổ chức hoặc chủ bản nháp cá nhân được thực hiện thao tác này.');
}

export async function templateCatalog(actor: AccessTokenPayload) {
  const organization = await requireDraftAccess(actor);
  return { templates: (await publishedAccountTemplates(actor.role === 'user')).map(({ sections: _sections, ...template }) => template), organization: { name: organization.name, taxCode: organization.taxCode ?? '', address: organization.address ?? '' }, role: actor.role };
}
export async function listDrafts(actor: AccessTokenPayload, page: number) {
  await requireDraftAccess(actor);
  const filter = scope(actor);
  const [items, total] = await Promise.all([
    ContractDraftModel.find(filter).select('title templateCode status revision createdBy updatedAt contractId pinnedAt').sort({ pinnedAt: -1, updatedAt: -1, _id: -1 }).skip((page - 1) * draftPageSize).limit(draftPageSize),
    ContractDraftModel.countDocuments(filter),
  ]);
  return { items: items.map(draftSummary), total, page, pages: Math.max(1, Math.ceil(total / draftPageSize)) };
}
function draftSummary(draft: InstanceType<typeof ContractDraftModel>) {
  return { id: draft.id, title: draft.title, templateCode: draft.templateCode, status: draft.status, revision: draft.revision, createdBy: draft.createdBy.toString(), updatedAt: draft.updatedAt, contractId: draft.contractId?.toString() ?? null, pinnedAt: draft.pinnedAt ?? null };
}
export async function pinDraft(actor: AccessTokenPayload, id: string, pinned: boolean) {
  await requireDraftAccess(actor);
  const existing = await findDraft(actor, id);
  if (Boolean(existing.pinnedAt) === pinned) return draftSummary(existing);
  const draft = await ContractDraftModel.findOneAndUpdate(scope(actor, id), { $set: { pinnedAt: pinned ? new Date() : null } }, { new: true, timestamps: false });
  if (!draft) throw AppError.notFound('Không tìm thấy bản nháp hợp đồng.');
  return draftSummary(draft);
}
export async function deleteDraft(actor: AccessTokenPayload, id: string, revision: number) {
  await requireDraftAccess(actor); await findDraft(actor, id);
  const result = await ContractDraftModel.updateOne({ ...scope(actor, id), revision, status: 'draft', ...unlocked() }, { $set: { deletedAt: new Date(), deletedBy: actor.sub, pinnedAt: null }, $unset: { generationToken: '', generationStartedAt: '' }, $inc: { revision: 1 } });
  if (!result.modifiedCount) throw AppError.conflict('Chỉ xóa bản nháp chưa gửi duyệt, không đang xử lý AI và chưa thay đổi. Hãy làm mới danh sách rồi thử lại.');
  return { id };
}
export async function getDraft(actor: AccessTokenPayload, id: string) {
  await requireDraftAccess(actor);
  return view(await findDraft(actor, id));
}
/** An uploaded contract: its text, its Word blocks with formatting, and the draft packed into a LawScan export. */
type ImportedContract = { text: string } & Partial<DocxContent>;
/** The draft packed into a LawScan Word file, if it fits the chosen template; otherwise null. */
function restoredDraft(snapshot: DraftSnapshot | undefined, input: DraftInput, values: Record<string, string>, template: ContractTemplate) {
  if (!snapshot || snapshot.templateCode !== input.templateCode) return null;
  try {
    const document = normalizeStudioDocument(snapshot.document, template);
    const stored = Object.fromEntries(Object.entries(snapshot.input).filter(([key]) => template.fields.some(field => field.key === key)));
    const restored = studioInput(document, { ...values, ...stored });
    validateInput(input.templateCode, restored, input.ourParty, false, template);
    return { document, values: restored };
  } catch {
    return null;
  }
}
/** The studio document of an uploaded file: its Word formatting when it can be kept, else its plain text. */
function importedDocument(imported: ImportedContract, template: ContractTemplate) {
  if (imported.blocks?.length) {
    try {
      return importedStudioDocument(imported.blocks, template);
    } catch {
      // Formatting the editor cannot hold; the plain text is used instead.
    }
  }
  return importedStudioDocument(imported.text, template);
}
export async function createDraft(actor: AccessTokenPayload, input: DraftInput, imported?: ImportedContract) {
  const organization = await requireDraftAccess(actor);
  const personal = actor.role === 'user';
  const template = await publishedAccountTemplate(input.templateCode, personal, input.templateId);
  const defaults = Object.fromEntries(template.fields.filter(field => field.defaultValue).map(field => [field.key, field.defaultValue!])) as Record<string, string>;
  // An uploaded text names its own parties, so the account's details are not filled into it.
  const prefilled = imported ? {} : personal
    ? input.templateCode === 'labor' ? { partnerName: organization.name } : { representative: organization.name }
    : { companyName: organization.name, companyAddress: organization.address ?? '', companyTaxCode: organization.taxCode ?? '' };
  const values = { ...defaults, ...Object.fromEntries(Object.entries(prefilled).filter(([key]) => template.fields.some(field => field.key === key))), ...input.input };
  validateInput(input.templateCode, values, input.ourParty, false, template);
  const restored = restoredDraft(imported?.snapshot, input, values, template);
  if (restored) Object.assign(values, restored.values);
  const document = restored ? restored.document
    : imported ? importedDocument(imported, template)
      : input.editorMode === 'studio' ? buildStudioTemplate(template, values, organization.name, input.ourParty) : null;
  const draft = await ContractDraftModel.create({
    ownerType: actor.orgId ? 'organization' : 'personal', orgId: actor.orgId ?? null, createdBy: actor.sub, title: input.title,
    templateCode: input.templateCode, templateVersion: template.version, ourParty: input.ourParty,
    templateJson: JSON.stringify(template),
    // A restored LawScan file is still an uploaded text: the AI can fill the fields left empty in it.
    ...(document ? { source: imported ? 'import' : 'template' } : {}),
    inputJson: JSON.stringify(values), organizationJson: JSON.stringify({ name: organization.name, taxCode: organization.taxCode ?? '', address: organization.address ?? '' }),
    ...(document ? { documentJson: JSON.stringify(document), content: studioText(document, template) } : {}),
  });
  return view(draft);
}
/**
 * Creates a studio draft from an uploaded contract file. A Word file LawScan exported and that was
 * not changed since restores the draft as it was; other Word files keep their formatting.
 */
export async function importDraft(actor: AccessTokenPayload, input: DraftImportInput, file?: Express.Multer.File) {
  await requireDraftAccess(actor);
  if (!file || file.buffer.length > DRAFT_IMPORT_MAX_BYTES)
    throw AppError.badRequest('Vui lòng chọn tệp hợp đồng tối đa 10 MB.');
  const { name, text } = await readUploadText(file, 60);
  const docx = /.docx$/i.test(name) ? await readDocxContent(file.buffer) : null;
  const title = (input.title?.trim() || name.replace(/\.(docx|pdf|txt)$/i, '').trim()).slice(0, 200);
  return createDraft(actor, {
    templateCode: input.templateCode,
    ...(input.templateId ? { templateId: input.templateId } : {}),
    title: title.length >= 2 ? title : 'Hợp đồng tải lên',
    ourParty: input.ourParty,
    input: {},
    editorMode: 'studio',
  }, { text, ...docx });
}
export async function updateDraft(actor: AccessTokenPayload, id: string, input: z.infer<typeof updateDraftSchema>) {
  await requireDraftAccess(actor);
  const existing = await findDraft(actor, id);
  if (existing.revision !== input.revision) throw AppError.conflict('Bản nháp đã thay đổi. Vui lòng tải lại.');
  if (input.legalSourceIds && JSON.stringify(input.legalSourceIds) !== JSON.stringify((existing.legalSourceIds ?? []).map(String))) {
    await validateStudioLaws(input.legalSourceIds, existing.templateCode);
  }
  const template = JSON.parse(existing.templateJson) as ContractTemplate;
  const document = input.document !== undefined ? normalizeStudioDocument(input.document, template) : null;
  if (existing.documentJson && !document) throw AppError.badRequest('Vui lòng lưu bằng trình soạn văn bản trực tiếp.');
  if (document && input.ourParty !== existing.ourParty) throw AppError.badRequest('Vai trò giao kết được chọn khi mở mẫu. Hãy tạo bản mới nếu cần đổi vai trò.');
  const values = document ? studioInput(document, input.input) : input.input;
  if (document && existing.documentJson) {
    const previousFields = studioInput(JSON.parse(existing.documentJson));
    const currentFields = studioInput(document);
    for (const key of Object.keys(previousFields)) if (!(key in currentFields)) values[key] = '';
  }
  validateInput(existing.templateCode as TemplateCode, values, input.ourParty, false, template);
  const changed = existing.ourParty !== input.ourParty || JSON.stringify(JSON.parse(existing.inputJson)) !== JSON.stringify(values);
  const content = document ? studioText(document, template) : changed ? '' : input.content;
  if (content.length > 80000) throw AppError.badRequest('Nội dung hợp đồng quá dài. Vui lòng rút gọn.');
  const draft = await ContractDraftModel.findOneAndUpdate({ ...scope(actor, id), status: 'draft', revision: input.revision, ...unlocked() }, {
    $set: { title: input.title, ourParty: input.ourParty, inputJson: JSON.stringify(values), content, ...(input.legalSourceIds ? { legalSourceIds: input.legalSourceIds } : {}), ...(document ? { documentJson: JSON.stringify(document) } : {}), ...(changed ? { generatedAt: null, generatedByModel: null, notes: '[]' } : {}) },
    $inc: { revision: 1 }, $unset: { generationToken: 1, generationStartedAt: 1 },
  }, { new: true });
  if (!draft) throw AppError.conflict('Bản nháp đã thay đổi, đang tạo bằng AI hoặc không còn ở trạng thái chỉnh sửa. Vui lòng tải lại.');
  return view(draft);
}

export async function openStudio(actor: AccessTokenPayload, id: string, revision: number) {
  await requireDraftAccess(actor);
  const draft = await findDraft(actor, id);
  if (draft.documentJson) return view(draft);
  const template = JSON.parse(draft.templateJson) as ContractTemplate;
  const document = draft.content.trim() ? legacyStudioDocument(draft.content, template) : buildStudioTemplate(template, JSON.parse(draft.inputJson), JSON.parse(draft.organizationJson).name, draft.ourParty);
  if (draft.status !== 'draft') return { ...view(draft), document };
  const updated = await ContractDraftModel.findOneAndUpdate({ ...scope(actor, id), revision, status: 'draft', ...unlocked() }, { $set: { documentJson: JSON.stringify(document), content: studioText(document, template) }, $inc: { revision: 1 } }, { new: true });
  if (!updated) throw AppError.conflict('Bản nháp đã thay đổi. Vui lòng tải lại.');
  return view(updated);
}

export async function copyToLatestTemplate(actor: AccessTokenPayload, id: string, revision: number) {
  await requireDraftAccess(actor);
  const draft = await findDraft(actor, id);
  if (draft.revision !== revision) throw AppError.conflict('Bản nháp đã thay đổi. Vui lòng tải lại.');
  const code = draft.templateCode as TemplateCode;
  const template = await publishedAccountTemplate(code, actor.role === 'user', (JSON.parse(draft.templateJson) as ContractTemplate).id);
  const oldInput = JSON.parse(draft.inputJson) as Record<string, string>;
  const input = migrateTemplateInput(template, oldInput);
  return createDraft(actor, { templateCode: code, templateId: template.id, title: `${draft.title.slice(0, 180)} (mẫu v${template.version})`, ourParty: draft.ourParty, input, ...(draft.documentJson ? { editorMode: 'studio' as const } : {}) });
}
export async function generateDraft(actor: AccessTokenPayload, id: string, revision: number) {
  await requireDraftAccess(actor);
  const existing = await findDraft(actor, id);
  const billingId = actor.orgId ?? actor.sub;
  if (existing.revision !== revision) throw AppError.conflict('Bản nháp đã thay đổi. Vui lòng tải lại.');
  if (existing.documentJson) throw AppError.badRequest('Hãy dùng trợ lý AI bên cạnh văn bản để đề xuất chỉnh sửa.');
  const code = existing.templateCode as TemplateCode;
  const input = JSON.parse(existing.inputJson) as Record<string, string>;
  validateInput(code, input, existing.ourParty, true, JSON.parse(existing.templateJson));
  const generationToken = randomBytes(24).toString('hex');
  const locked = await ContractDraftModel.findOneAndUpdate({ ...scope(actor, id), status: 'draft', revision, ...unlocked() }, { $set: { generationToken, generationStartedAt: new Date() } }, { new: true });
  if (!locked) throw AppError.conflict('Bản nháp đã thay đổi hoặc đang được tạo. Vui lòng tải lại.');
  let usageRunId: string | undefined;
  try {
    const { run } = await reserveUsage({ orgId: billingId, userId: actor.sub, draftId: id, kind: 'drafting', idempotencyKey: generationToken, payload: { revision } }, new Date(), lockLifetime);
    usageRunId = run.id;
    const generated = await generateDraftContent(code, input, JSON.parse(existing.organizationJson).name, existing.ourParty, JSON.parse(existing.templateJson));
    await requireDraftAccess(actor);
    await finishUsage(billingId, run.id, true, { draftId: id, revision: revision + 1 }, async session => {
      const updated = await ContractDraftModel.updateOne({ ...scope(actor, id), status: 'draft', revision, generationToken }, {
        $set: { content: generated.content, notes: JSON.stringify(generated.notes), generatedAt: new Date(), generatedByModel: env.GEMINI_MODEL },
        $inc: { revision: 1 }, $unset: { generationToken: 1, generationStartedAt: 1 },
      }, { session });
      if (!updated.modifiedCount) throw AppError.conflict('Bản nháp đã thay đổi. Nội dung mới chưa được lưu.');
    });
    return view(await findDraft(actor, id));
  } catch (error) {
    if (usageRunId) await finishUsage(billingId, usageRunId, false);
    throw draftingError(error);
  } finally {
    await ContractDraftModel.updateOne({ _id: id, generationToken }, { $unset: { generationToken: 1, generationStartedAt: 1 } });
  }
}
export async function decideDraft(actor: AccessTokenPayload, id: string, revision: number, action: 'submit' | 'approve' | 'return', note: string) {
  await requireDraftAccess(actor);
  const draft = await findDraft(actor, id);
  if (draft.revision !== revision) throw AppError.conflict('Bản nháp đã thay đổi. Vui lòng tải lại.');
  if (action === 'return') requireDraftApprover(actor);
  // Staff complete their own draft; old clients submitting for approval now
  // complete it directly. findDraft/scope still enforce authorship and tenant.
  if (actor.role === 'staff' && action === 'submit') action = 'approve';
  if (actor.role === 'user' && action === 'submit') throw AppError.badRequest('Hãy tự duyệt bản nháp cá nhân trước khi xuất hợp đồng.');
  if (action === 'return' && !note.trim()) throw AppError.badRequest('Vui lòng nhập lý do yêu cầu chỉnh sửa.');
  if (action !== 'return') {
    const template = JSON.parse(draft.templateJson) as ContractTemplate;
    const input = JSON.parse(draft.inputJson) as Record<string, string>;
    if (isUploadedDraft(draft)) {
      // An uploaded text needs only the fields placed in it; the values it has must still be valid.
      validateInput(draft.templateCode as TemplateCode, input, draft.ourParty, false, template);
      const document = JSON.parse(draft.documentJson) as StudioDocument;
      const missing = missingPlacedFields(template, document, input);
      if (missing.length) throw AppError.badRequest(missing.map(field => `Vui lòng nhập ${field.label.toLowerCase()}`).join('. '));
      // Only the values shown in the text must be well formed.
      const linked = linkedFieldKeys(document);
      const malformed = template.fields.filter(field => linked.has(field.key)).map(field => fieldFormatError(field, input[field.key] ?? '')).filter(Boolean);
      if (malformed.length) throw AppError.badRequest(malformed.join('. '));
    } else validateInput(draft.templateCode as TemplateCode, input, draft.ourParty, true, template);
    if (draft.content.trim().length < 200) throw AppError.badRequest('Vui lòng tạo và kiểm tra nội dung hợp đồng trước.');
  }
  const allowed = action === 'approve' ? ['draft', 'pending_approval'] : action === 'return' ? ['pending_approval'] : ['draft'];
  const updated = await ContractDraftModel.findOneAndUpdate({ ...scope(actor, id), revision, status: { $in: allowed }, ...unlocked() }, {
    $set: { status: action === 'approve' ? 'approved' : action === 'submit' ? 'pending_approval' : 'draft', decisionNote: note, ...(action === 'approve' ? { approvedBy: actor.sub, approvedAt: new Date() } : {}) },
    $inc: { revision: 1 }, $unset: { generationToken: 1, generationStartedAt: 1 },
  }, { new: true });
  if (!updated) throw AppError.conflict('Bản nháp đã thay đổi hoặc không thể thực hiện thao tác này. Vui lòng tải lại.');
  return view(updated);
}
export async function exportDraft(actor: AccessTokenPayload, id: string) {
  await requireDraftAccess(actor);
  const draft = await findDraft(actor, id);
  if (draft.status !== 'approved') throw AppError.conflict('Cần hoàn tất bản nháp trước khi xuất hợp đồng.');
  return { content: draft.content, title: draft.title, document: draft.documentJson ? JSON.parse(draft.documentJson) : null, template: JSON.parse(draft.templateJson), buffer: await draftDocx(draft, true) };
}
/** The Word file of a draft; a downloaded copy carries the draft so uploading it again restores it. */
function draftDocx(draft: InstanceType<typeof ContractDraftModel>, packDraft = false) {
  if (!draft.documentJson) return createDraftDocx(draft.content);
  const document = JSON.parse(draft.documentJson);
  const snapshot = packDraft ? { templateCode: draft.templateCode, document, input: JSON.parse(draft.inputJson) } : undefined;
  return createStudioDocx(document, JSON.parse(draft.templateJson), snapshot);
}
export async function publishDraft(actor: AccessTokenPayload, id: string, revision: number) {
  await requireDraftAccess(actor);
  if (!actor.orgId) throw AppError.forbidden('Cần thiết lập không gian làm việc trước khi chuyển sang rà soát.');
  const draft = await findDraft(actor, id);
  if (draft.templateCode === 'rental') throw AppError.badRequest('Mẫu thuê nhà hỗ trợ soạn và tải Word/PDF; chưa hỗ trợ chuyển sang rà soát.');
  if (draft.contractId) return { contractId: draft.contractId.toString() };
  if (draft.status !== 'approved' || draft.revision !== revision) throw AppError.conflict('Vui lòng hoàn tất và tải lại bản nháp trước khi chuyển sang rà soát.');
  const filename = `hop-dong-${draft.templateCode}-${draft.id}.docx`;
  const buffer = await draftDocx(draft);
  const pageCount = await countDocxPages(buffer);
  const stored = await uploadContractFile(buffer, actor.orgId!, filename);
  try {
    await requireDraftAccess(actor);
    const contractId = await mongoose.connection.transaction(async session => {
      const [contract] = await ContractModel.create([{ ownerType: 'organization', orgId: actor.orgId, uploadedBy: actor.sub, title: draft.title, type: draft.templateCode, ourParty: draft.ourParty,
        classification: { status: 'completed', outcome: 'supported', type: draft.templateCode, ourParty: draft.ourParty, source: 'user', confirmedAt: new Date() } }], { session });
      await ContractVersionModel.create([{ contractId: contract._id, versionNumber: 1, createdBy: actor.sub, extractedText: draft.content, extractionStatus: 'completed', extractionQuality: { method: 'docx', pageCount, ocrPageCount: 0, lowConfidence: false }, fileKey: stored.key, fileResourceType: stored.resourceType, fileDeliveryType: stored.deliveryType, fileFormat: stored.format, fileName: filename, fileHash: fileHashOf(buffer), mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }], { session });
      const updated = await ContractDraftModel.updateOne({ ...scope(actor, id), status: 'approved', revision, contractId: null }, { $set: { contractId: contract._id }, $inc: { revision: 1 } }, { session });
      if (!updated.modifiedCount) throw AppError.conflict('Bản nháp đã được chuyển sang rà soát. Vui lòng tải lại.');
      return contract.id;
    });
    return { contractId };
  } catch (error) {
    await deleteContractFile(stored).catch(() => logger.warn('Failed to clean up a generated contract file'));
    throw error;
  }
}
