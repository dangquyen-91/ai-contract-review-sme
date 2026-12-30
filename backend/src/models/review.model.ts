import { Schema, model, Types, InferSchemaType } from 'mongoose';
import { assessmentSourceSchema, checkCoverageSchema, issueCountsSchema, keyTermSchema, summaryContextSchema, summarySourceSchema } from './contractVersion.model';
import { policyRuleSchema } from './organization.model';
import { BASIS_KINDS, FINDING_GROUPS, FINDING_OUTCOMES, RISK_DETECTED_BY, RISK_FINDING_TYPES } from './riskFinding.model';

export const REVIEW_STATUSES = ['queued', 'running', 'completed', 'failed', 'cancelled'] as const;

export const REVIEW_ERROR_CODES = [
  'AI_OVERLOADED',
  'EXTRACTION_TIMEOUT',
  'EXTRACTION_FAILED',
  'CONTRACT_DELETED',
  'CREDIT_EXPIRED',
  'CANCELLED',
  'UNKNOWN',
] as const;

export const REVIEW_STAGES = [
  'waiting_for_extraction',
  'segmentation',
  'summary',
  'risk_detection',
] as const;

export const REVIEW_STAGE_STATUSES = ['pending', 'running', 'completed', 'failed'] as const;

const stageStatus = { type: String, enum: REVIEW_STAGE_STATUSES, default: 'pending' };

const findingSnapshotSchema = new Schema(
  {
    findingType: { type: String, enum: RISK_FINDING_TYPES, required: true },
    checkCode: { type: String },
    checkGroup: { type: String, enum: FINDING_GROUPS, required: true },
    outcome: { type: String, enum: FINDING_OUTCOMES, required: true },
    label: { type: String, required: true },
    title: { type: String, required: true },
    clauseIndex: { type: Number },
    clauseTitle: { type: String },
    detectedBy: { type: String, enum: RISK_DETECTED_BY },
  },
  { _id: false },
);

export const CRITERION_OUTCOMES = ['passed', 'failed', 'not_applicable', 'not_checked', 'unverified'] as const;

export const CRITERION_SOURCES = ['criteria_set', 'document', 'company'] as const;

const criterionResultSchema = new Schema(
  {
    code: { type: String, required: true },
    source: { type: String, enum: CRITERION_SOURCES, required: true },
    group: { type: String, enum: FINDING_GROUPS, required: true },
    topic: { type: String, required: true },
    title: { type: String, required: true },
    outcome: { type: String, enum: CRITERION_OUTCOMES, required: true },
    label: { type: String, required: true },
    reason: { type: String },
    clauseIndex: { type: Number },
    observed: { type: Schema.Types.Mixed },
    limit: { type: Number },
    limitKind: { type: String, enum: ['at_most', 'at_least'] },
    unit: { type: String },
    basisKind: { type: String, enum: BASIS_KINDS, required: true },
    occurrences: { type: Number },
    industry: { type: String },
  },
  { _id: false },
);

const policySnapshotSchema = new Schema(
  {
    revision: { type: Number, required: true },
    rules: { type: [policyRuleSchema], default: [] },
  },
  { _id: false },
);

const reviewResultSchema = new Schema(
  {
    issueCounts: { type: issueCountsSchema, default: undefined },
    checkCoverage: { type: checkCoverageSchema, default: undefined },
    overallAssessment: { type: [String], default: [] },
    assessmentSources: { type: [assessmentSourceSchema], default: undefined },
    summaryPoints: { type: [String], default: [] },
    summarySources: { type: [summarySourceSchema], default: undefined },
    summaryContext: { type: summaryContextSchema, default: undefined },
    clauseCount: { type: Number, required: true },
    findings: { type: [findingSnapshotSchema], default: [] },
    keyTerms: { type: [keyTermSchema], default: undefined },
    partial: { type: Boolean, default: false },
  },
  { _id: false },
);

const reviewSchema = new Schema(
  {
    contractId: { type: Types.ObjectId, ref: 'Contract', required: true },
    versionId: { type: Types.ObjectId, ref: 'ContractVersion', required: true },
    orgId: { type: Types.ObjectId, required: true, index: true },
    requestedBy: { type: Types.ObjectId, ref: 'User', required: true },
    idempotencyKey: { type: String, required: true },
    usageRunId: { type: Types.ObjectId, ref: 'UsageRun', required: true },
    status: { type: String, enum: REVIEW_STATUSES, default: 'queued', index: true },
    activeLock: { type: Boolean },
    currentStage: { type: String, enum: REVIEW_STAGES },
    stageDetail: { type: String },
    stages: {
      segmentation: stageStatus,
      summary: stageStatus,
      riskDetection: stageStatus,
    },
    analysisFocus: { type: String },
    criteriaSetReleaseId: { type: Types.ObjectId, ref: 'CriteriaSetRelease' },
    policySnapshot: { type: policySnapshotSchema, default: undefined, select: false },
    industry: { type: String, default: undefined },
    aiModel: { type: String },
    error: { type: String },
    errorCode: { type: String, enum: REVIEW_ERROR_CODES },
    cancelRequested: { type: Boolean },
    startedAt: { type: Date },
    finishedAt: { type: Date },
    result: { type: reviewResultSchema, default: undefined },
    criteria: { type: [criterionResultSchema], default: undefined, select: false },
  },
  { timestamps: true },
);

reviewSchema.index({ contractId: 1, createdAt: -1 });
reviewSchema.index({ finishedAt: 1, orgId: 1, status: 1 }, { name: 'report_finished_reviews' });
reviewSchema.index({ status: 1, createdAt: 1, orgId: 1 }, { name: 'report_pending_reviews' });
reviewSchema.index({ orgId: 1, idempotencyKey: 1 }, { unique: true });
reviewSchema.index(
  { contractId: 1 },
  { unique: true, partialFilterExpression: { activeLock: true }, name: 'one_active_review_per_contract' },
);

export type Review = InferSchemaType<typeof reviewSchema>;
export const ReviewModel = model('Review', reviewSchema);
