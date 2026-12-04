import { Schema, model, Types, InferSchemaType } from 'mongoose';

const llmResponseSchema = new Schema(
  {
    versionId: { type: Types.ObjectId, ref: 'ContractVersion', required: true },
    key: { type: String, required: true },
    model: { type: String, required: true },
    response: { type: String, required: true },
  },
  { timestamps: true },
);

llmResponseSchema.index({ versionId: 1, key: 1 }, { unique: true });

export type LlmResponse = InferSchemaType<typeof llmResponseSchema>;
export const LlmResponseModel = model('LlmResponse', llmResponseSchema);
