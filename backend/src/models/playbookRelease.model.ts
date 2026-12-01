import { Schema, model, Types, InferSchemaType } from 'mongoose';

export const PLAYBOOK_RELEASE_STATUSES = ['active', 'superseded'] as const;

const releaseStatsSchema = new Schema(
  {
    facts: { type: Number, required: true },
    clausePlaybooks: { type: Number, required: true },
    contractPlaybooks: { type: Number, required: true },
    checks: { type: Number, required: true },
    approvedChecks: { type: Number, required: true },
    legalRefs: { type: Number, required: true },
    verifiedLegalRefs: { type: Number, required: true },
  },
  { _id: false },
);

const unitRevisionSchema = new Schema(
  {
    unitId: { type: Types.ObjectId, ref: 'PlaybookUnit', required: true },
    revision: { type: Number, required: true },
  },
  { _id: false },
);

const unverifiedRefSchema = new Schema(
  {
    checkCode: { type: String, required: true },
    sourceCode: { type: String, required: true },
    article: { type: Number, required: true },
    clause: { type: Number },
    verifyText: { type: String, required: true },
    status: { type: String, required: true },
  },
  { _id: false },
);

const verificationSchema = new Schema(
  {
    checkedAt: { type: Date, required: true },
    trigger: { type: String, required: true },
    legalRefs: { type: Number, required: true },
    verifiedLegalRefs: { type: Number, required: true },
    unverifiedRefs: { type: [unverifiedRefSchema], default: [] },
  },
  { _id: false },
);

const playbookReleaseSchema = new Schema(
  {
    version: { type: String, required: true, immutable: true },
    status: { type: String, enum: PLAYBOOK_RELEASE_STATUSES, required: true },
    definitionJson: { type: String, required: true, immutable: true, select: false },
    notes: { type: String, default: '' },
    stats: { type: releaseStatsSchema, required: true },
    verification: { type: verificationSchema, default: undefined },
    unitRevisions: { type: [unitRevisionSchema], default: [] },
    publishedBy: { type: Types.ObjectId, ref: 'User', default: null },
    publishedAt: { type: Date, required: true },
  },
  { timestamps: true },
);

playbookReleaseSchema.index({ version: 1 }, { unique: true });
playbookReleaseSchema.index({ status: 1 }, { unique: true, partialFilterExpression: { status: 'active' } });
playbookReleaseSchema.index({ publishedAt: -1 });

export type PlaybookRelease = InferSchemaType<typeof playbookReleaseSchema>;
export const PlaybookReleaseModel = model('PlaybookRelease', playbookReleaseSchema);
