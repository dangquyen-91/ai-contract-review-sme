import { Schema, model, Types, InferSchemaType } from 'mongoose';
import { FINDING_GROUPS, RISK_FINDING_TYPES } from './riskFinding.model';

export const EXPERT_REVIEW_STATUSES = ['requested', 'in_progress', 'approved', 'returned'] as const;

export const OPEN_EXPERT_REVIEW_STATUSES: (typeof EXPERT_REVIEW_STATUSES)[number][] = ['requested', 'in_progress'];

export const EXPERT_ACTIONS = ['confirm', 'adjust', 'reject', 'add', 'remove'] as const;

export const EXPERT_CHAT_SENDERS = ['requester', 'expert'] as const;

const findingSnapshotSchema = new Schema(
  {
    findingType: { type: String, enum: RISK_FINDING_TYPES },
    checkGroup: { type: String, enum: FINDING_GROUPS },
    label: { type: String },
    title: { type: String },
    problem: { type: [String], default: undefined },
    consequences: { type: [String], default: undefined },
    recommendations: { type: [String], default: undefined },
    clauseIndex: { type: Number },
  },
  { _id: false },
);

const expertActionSchema = new Schema(
  {
    riskFindingId: { type: Types.ObjectId, ref: 'RiskFinding', required: true },
    expertId: { type: Types.ObjectId, ref: 'User', required: true },
    attempt: { type: Number, required: true },
    action: { type: String, enum: EXPERT_ACTIONS, required: true },
    reason: { type: String },
    before: { type: findingSnapshotSchema, default: undefined },
    after: { type: findingSnapshotSchema, default: undefined },
    createdAt: { type: Date, required: true },
  },
);

const expertChatMessageSchema = new Schema(
  {
    attempt: { type: Number, required: true },
    sequence: { type: Number, required: true },
    senderId: { type: Types.ObjectId, ref: 'User', required: true },
    senderType: { type: String, enum: EXPERT_CHAT_SENDERS, required: true },
    clientMessageId: { type: String, required: true },
    content: { type: String, required: true },
    createdAt: { type: Date, required: true },
  },
);

const expertReviewSchema = new Schema(
  {
    reviewId: { type: Types.ObjectId, ref: 'Review', required: true, unique: true },
    contractId: { type: Types.ObjectId, ref: 'Contract', required: true },
    orgId: { type: Types.ObjectId, ref: 'Organization', required: true },
    status: { type: String, enum: EXPERT_REVIEW_STATUSES, required: true },
    attempt: { type: Number, required: true, default: 1 },
    chatSequence: { type: Number, default: 0 },
    requestedBy: { type: Types.ObjectId, ref: 'User', required: true },
    requestNote: { type: String },
    requestedAt: { type: Date, required: true },
    consentedAt: { type: Date },
    consentedBy: { type: Types.ObjectId, ref: 'User' },
    shareOriginalFile: { type: Boolean, default: false },
    expertId: { type: Types.ObjectId, ref: 'User' },
    assignedAt: { type: Date },
    completedAt: { type: Date },
    decisionNote: { type: String },
    actions: { type: [expertActionSchema], default: undefined, select: false },
    messages: { type: [expertChatMessageSchema], default: undefined, select: false },
  },
  { timestamps: true },
);

expertReviewSchema.index({ orgId: 1, status: 1, requestedAt: -1 });
expertReviewSchema.index({ status: 1, expertId: 1 });
expertReviewSchema.index({ expertId: 1, completedAt: 1 });
expertReviewSchema.index({ contractId: 1, status: 1 });
expertReviewSchema.index({ orgId: 1, contractId: 1, requestedAt: -1, _id: -1 });

export type ExpertReview = InferSchemaType<typeof expertReviewSchema>;
export type ExpertActionType = (typeof EXPERT_ACTIONS)[number];
export const ExpertReviewModel = model('ExpertReview', expertReviewSchema);
