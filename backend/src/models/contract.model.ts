import { Schema, model, Types, InferSchemaType } from 'mongoose';
import { encryptedString } from '../utils/fieldEncryption';

export const CONTRACT_STATUSES = [
  'uploaded',
  'processing',
  'reviewed',
  'archived',
  'unsupported',
] as const;

export const CLASSIFICATION_STATUSES = ['pending', 'running', 'completed', 'failed'] as const;
export const CLASSIFICATION_OUTCOMES = [
  'supported',
  'unsupported_type',
  'not_contract',
  'not_allowed_for_account',
] as const;
export const CLASSIFICATION_SOURCES = ['ai', 'user'] as const;
export const OWNER_TYPES = ['organization', 'personal'] as const;
export type OwnerType = (typeof OWNER_TYPES)[number];

export const ISSUE_DECISIONS = ['request_change', 'accept_risk'] as const;
export type IssueDecision = (typeof ISSUE_DECISIONS)[number];
export const ISSUE_SOURCES = ['playbook', 'document', 'company'] as const;
export const APPROVAL_STATUSES = ['submitted', 'approved', 'rejected', 'withdrawn'] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export function ownerRef(this: { ownerType?: string }) {
  return this.ownerType === 'personal' ? 'User' : 'Organization';
}

const detectedPartySchema = new Schema(
  {
    name: { type: String, required: true },
    partyCode: { type: String },
  },
  { _id: false },
);

const classificationSchema = new Schema(
  {
    status: { type: String, enum: CLASSIFICATION_STATUSES, default: 'pending' },
    outcome: { type: String, enum: CLASSIFICATION_OUTCOMES },
    detectedLabel: { type: String },
    type: { type: String },
    ourParty: { type: String },
    confidence: { type: Number, min: 0, max: 1 },
    parties: { type: [detectedPartySchema], default: undefined },
    source: { type: String, enum: CLASSIFICATION_SOURCES },
    error: { type: String },
    startedAt: { type: Date },
    finishedAt: { type: Date },
    confirmedAt: { type: Date },
  },
  { _id: false },
);

export const PAID_REVIEW_STATUSES = ['available', 'reserved', 'consumed'] as const;
export type PaidReviewStatus = (typeof PAID_REVIEW_STATUSES)[number];

const paidReviewSchema = new Schema(
  {
    versionId: { type: Types.ObjectId, ref: 'ContractVersion', required: true },
    pageCount: { type: Number, required: true },
    units: { type: Number, required: true },
    amount: { type: Number, required: true },
    status: { type: String, enum: PAID_REVIEW_STATUSES, default: 'available', required: true },
    runId: { type: Types.ObjectId, ref: 'UsageRun' },
    orderCodes: { type: [Number], required: true },
  },
  { _id: false },
);

const reviewChatSchema = new Schema(
  {
    allowance: { type: Number, default: 0, min: 0 },
    used: { type: Number, default: 0, min: 0 },
    reserved: { type: Number, default: 0, min: 0 },
  },
  { _id: false },
);

const issueProposalSchema = new Schema(
  {
    revisedText: { type: String, ...encryptedString },
    reason: { type: String, ...encryptedString },
    editedBy: { type: Types.ObjectId, ref: 'User', required: true },
    editedAt: { type: Date, required: true },
  },
  { _id: false },
);

const issueDecisionSchema = new Schema(
  {
    code: { type: String, required: true },
    source: { type: String, enum: ISSUE_SOURCES, required: true },
    title: { type: String, required: true },
    decision: { type: String, enum: ISSUE_DECISIONS, required: true },
    note: { type: String, ...encryptedString },
    decidedBy: { type: Types.ObjectId, ref: 'User', required: true },
    decidedAt: { type: Date, required: true },
    versionId: { type: Types.ObjectId, ref: 'ContractVersion', required: true },
    reviewId: { type: Types.ObjectId, ref: 'Review', required: true },
    observed: { type: Schema.Types.Mixed },
    clauseFingerprint: { type: String },
    proposal: { type: issueProposalSchema, default: undefined },
  },
  { _id: false },
);

const acceptedRiskSchema = new Schema(
  {
    code: { type: String, required: true },
    source: { type: String, enum: ISSUE_SOURCES, required: true },
    title: { type: String, required: true },
    note: { type: String, ...encryptedString },
    decidedBy: { type: Types.ObjectId, ref: 'User', required: true },
  },
  { _id: false },
);

const approvalSchema = new Schema(
  {
    status: { type: String, enum: APPROVAL_STATUSES, required: true },
    versionId: { type: Types.ObjectId, ref: 'ContractVersion', required: true },
    reviewId: { type: Types.ObjectId, ref: 'Review', required: true },
    submittedBy: { type: Types.ObjectId, ref: 'User' },
    submittedAt: { type: Date },
    decidedBy: { type: Types.ObjectId, ref: 'User' },
    decidedAt: { type: Date },
    note: { type: String, ...encryptedString },
    acceptedRisks: { type: [acceptedRiskSchema], default: undefined },
  },
  { _id: false },
);

const contractSchema = new Schema(
  {
    ownerType: { type: String, enum: OWNER_TYPES, required: true, index: true },
    orgId: { type: Types.ObjectId, ref: ownerRef, required: true, index: true },
    uploadedBy: { type: Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true },
    type: { type: String, index: true },
    ourParty: { type: String },
    industry: { type: String, index: true },
    status: { type: String, enum: CONTRACT_STATUSES, default: 'uploaded', index: true },
    classification: { type: classificationSchema, default: undefined },
    paidReview: { type: paidReviewSchema, default: undefined, select: false },
    reviewChat: { type: reviewChatSchema, default: undefined, select: false },
    issueDecisions: { type: [issueDecisionSchema], default: undefined, select: false },
    approval: { type: approvalSchema, default: undefined, select: false },
  },
  { timestamps: true },
);

contractSchema.index({ title: 'text' });
contractSchema.index({ createdAt: 1, orgId: 1 }, { name: 'report_uploads' });
contractSchema.index(
  { status: 1, updatedAt: 1 },
  { partialFilterExpression: { status: 'unsupported' }, name: 'unsupported_cleanup' },
);

export type Contract = InferSchemaType<typeof contractSchema>;
export const ContractModel = model('Contract', contractSchema);

export function isContractConfirmed(contract: { type?: string | null }): contract is { type: string } {
  return Boolean(contract.type);
}
