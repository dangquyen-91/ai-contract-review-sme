import { Schema, model, Types, InferSchemaType } from 'mongoose';

export const PLAYBOOK_UNIT_KINDS = ['facts', 'clause', 'contract'] as const;
export type PlaybookUnitKind = (typeof PLAYBOOK_UNIT_KINDS)[number];

export const PLAYBOOK_UNIT_STATUSES = ['active', 'retired'] as const;

const playbookUnitSchema = new Schema(
  {
    kind: { type: String, enum: PLAYBOOK_UNIT_KINDS, required: true, immutable: true },
    key: { type: String, required: true, immutable: true },
    title: { type: String, required: true },
    status: { type: String, enum: PLAYBOOK_UNIT_STATUSES, default: 'active', required: true },
    revision: { type: Number, default: 0, required: true },
    draftJson: { type: String, required: true },
    publishedJson: { type: String, default: null },
    hasUnpublishedChanges: { type: Boolean, default: true, required: true },
    createdBy: { type: Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

playbookUnitSchema.index({ kind: 1, key: 1 }, { unique: true });

export type PlaybookUnit = InferSchemaType<typeof playbookUnitSchema>;
export const PlaybookUnitModel = model('PlaybookUnit', playbookUnitSchema);
