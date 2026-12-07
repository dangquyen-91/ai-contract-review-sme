import { Schema, model, Types, InferSchemaType } from 'mongoose';
import { decryptOnSerialize, encryptedString } from '../utils/fieldEncryption';
import { CLAUSE_CATEGORIES } from './clauseTypeTaxonomy.model';

const clauseSchema = new Schema(
  {
    contractVersionId: { type: Types.ObjectId, ref: 'ContractVersion', required: true, index: true },
    reviewId: { type: Types.ObjectId, ref: 'Review', required: true },
    orgId: { type: Types.ObjectId, ref: 'Organization', required: true, index: true },
    index: { type: Number, required: true },
    title: { type: String },
    text: { type: String, required: true, ...encryptedString },
    startOffset: { type: Number, required: true },
    endOffset: { type: Number, required: true },
    clauseType: { type: String, enum: CLAUSE_CATEGORIES, required: true },
    summary: { type: String, required: true },
    summaryKind: { type: String, enum: ['ai_verified', 'excerpt'] },
  },
  { timestamps: true, ...decryptOnSerialize },
);

clauseSchema.index({ contractVersionId: 1, index: 1 });
clauseSchema.index({ reviewId: 1, index: 1 });
clauseSchema.index({ orgId: 1, clauseType: 1 });

export type Clause = InferSchemaType<typeof clauseSchema>;
export const ClauseModel = model('Clause', clauseSchema);
