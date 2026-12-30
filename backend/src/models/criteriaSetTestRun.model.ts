import { Schema, model, Types, InferSchemaType } from 'mongoose';
import { decryptOnSerialize, encryptedString } from '../utils/fieldEncryption';

export const CRITERIA_SET_TEST_RUN_STATUSES = ['queued', 'running', 'completed', 'failed'] as const;
export const CRITERIA_SET_TEST_RUN_STAGES = ['extracting', 'segmenting', 'collecting_evidence', 'evaluating_candidate', 'evaluating_active'] as const;

const storedFileSchema = new Schema(
  {
    key: { type: String, required: true },
    resourceType: { type: String, required: true },
    deliveryType: { type: String, required: true },
    format: { type: String },
  },
  { _id: false },
);

const criteriaSetTestRunSchema = new Schema(
  {
    createdBy: { type: Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: CRITERIA_SET_TEST_RUN_STATUSES, default: 'queued', required: true },
    stage: { type: String, enum: CRITERIA_SET_TEST_RUN_STAGES },
    error: { type: String },
    fileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    sourceFile: { type: storedFileSchema, default: undefined },
    sourceRunId: { type: Types.ObjectId, ref: 'CriteriaSetTestRun' },
    contractType: { type: String, required: true },
    ourParty: { type: String },
    industry: { type: String },
    baseReleaseId: { type: Types.ObjectId, ref: 'CriteriaSetRelease', required: true },
    baseVersion: { type: String, required: true },
    candidateFingerprint: { type: String, required: true },
    promptFingerprint: { type: String, required: true },
    candidateJson: { type: String, required: true, select: false },
    extractedText: { type: String, select: false, ...encryptedString },
    clausesJson: { type: String, select: false, ...encryptedString },
    resultJson: { type: String, select: false, ...encryptedString },
    summary: { type: Schema.Types.Mixed, default: undefined },
    startedAt: { type: Date },
    finishedAt: { type: Date },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, ...decryptOnSerialize },
);

criteriaSetTestRunSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
criteriaSetTestRunSchema.index({ createdBy: 1, createdAt: -1 });
criteriaSetTestRunSchema.index({ promptFingerprint: 1, status: 1 });

export type CriteriaSetTestRun = InferSchemaType<typeof criteriaSetTestRunSchema>;
export const CriteriaSetTestRunModel = model('CriteriaSetTestRun', criteriaSetTestRunSchema);
