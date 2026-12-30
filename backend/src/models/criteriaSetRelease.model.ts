import { Schema, model, Types, InferSchemaType } from 'mongoose';

export const CRITERIA_SET_RELEASE_STATUSES = ['active', 'superseded'] as const;

const releaseStatsSchema = new Schema(
  {
    facts: { type: Number, required: true },
    clauseCriteriaSets: { type: Number, required: true },
    contractCriteriaSets: { type: Number, required: true },
    checks: { type: Number, required: true },
    approvedChecks: { type: Number, required: true },
    legalRefs: { type: Number, required: true },
    verifiedLegalRefs: { type: Number, required: true },
  },
  { _id: false },
);

const unitRevisionSchema = new Schema(
  {
    unitId: { type: Types.ObjectId, ref: 'CriteriaSetUnit', required: true },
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

const criteriaSetReleaseSchema = new Schema(
  {
    version: { type: String, required: true, immutable: true },
    status: { type: String, enum: CRITERIA_SET_RELEASE_STATUSES, required: true },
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

criteriaSetReleaseSchema.index({ version: 1 }, { unique: true });
criteriaSetReleaseSchema.index({ status: 1 }, { unique: true, partialFilterExpression: { status: 'active' } });
criteriaSetReleaseSchema.index({ publishedAt: -1 });

export type CriteriaSetRelease = InferSchemaType<typeof criteriaSetReleaseSchema>;
export const CriteriaSetReleaseModel = model('CriteriaSetRelease', criteriaSetReleaseSchema);
