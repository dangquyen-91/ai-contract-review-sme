import { Schema, model, Types, InferSchemaType } from 'mongoose';
import { decryptOnSerialize, encryptedString } from '../utils/fieldEncryption';

export const PLAYBOOK_TEST_RUN_STATUSES = ['queued', 'running', 'completed', 'failed'] as const;
export const PLAYBOOK_TEST_RUN_STAGES = ['extracting', 'segmenting', 'collecting_evidence', 'evaluating_candidate', 'evaluating_active'] as const;

const storedFileSchema = new Schema(
  {
    key: { type: String, required: true },
    resourceType: { type: String, required: true },
    deliveryType: { type: String, required: true },
    format: { type: String },
  },
  { _id: false },
);

const playbookTestRunSchema = new Schema(
  {
    createdBy: { type: Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: PLAYBOOK_TEST_RUN_STATUSES, default: 'queued', required: true },
    stage: { type: String, enum: PLAYBOOK_TEST_RUN_STAGES },
    error: { type: String },
    fileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    sourceFile: { type: storedFileSchema, default: undefined },
    sourceRunId: { type: Types.ObjectId, ref: 'PlaybookTestRun' },
    contractType: { type: String, required: true },
    ourParty: { type: String },
    industry: { type: String },
    baseReleaseId: { type: Types.ObjectId, ref: 'PlaybookRelease', required: true },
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

playbookTestRunSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
playbookTestRunSchema.index({ createdBy: 1, createdAt: -1 });
playbookTestRunSchema.index({ promptFingerprint: 1, status: 1 });

export type PlaybookTestRun = InferSchemaType<typeof playbookTestRunSchema>;
export const PlaybookTestRunModel = model('PlaybookTestRun', playbookTestRunSchema);
