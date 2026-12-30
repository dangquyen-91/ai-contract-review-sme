import { Schema, model, Types, InferSchemaType } from 'mongoose';

export const CRITERIA_SET_UNIT_KINDS = ['facts', 'clause', 'contract'] as const;
export type CriteriaSetUnitKind = (typeof CRITERIA_SET_UNIT_KINDS)[number];

export const CRITERIA_SET_UNIT_STATUSES = ['active', 'retired'] as const;

const criteriaSetUnitSchema = new Schema(
  {
    kind: { type: String, enum: CRITERIA_SET_UNIT_KINDS, required: true, immutable: true },
    key: { type: String, required: true, immutable: true },
    title: { type: String, required: true },
    status: { type: String, enum: CRITERIA_SET_UNIT_STATUSES, default: 'active', required: true },
    revision: { type: Number, default: 0, required: true },
    draftJson: { type: String, required: true },
    publishedJson: { type: String, default: null },
    hasUnpublishedChanges: { type: Boolean, default: true, required: true },
    createdBy: { type: Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

criteriaSetUnitSchema.index({ kind: 1, key: 1 }, { unique: true });

export type CriteriaSetUnit = InferSchemaType<typeof criteriaSetUnitSchema>;
export const CriteriaSetUnitModel = model('CriteriaSetUnit', criteriaSetUnitSchema);
