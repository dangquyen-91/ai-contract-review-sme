import { Schema, model } from 'mongoose';

/** What an AI call was made for; `content` is LawScan's own work on legal sources and criteria. */
export const AI_FEATURES = ['analysis', 'chat', 'drafting', 'content', 'other'] as const;
export type AiFeature = (typeof AI_FEATURES)[number];

export const AI_KEY_STATES = ['ok', 'invalid', 'limited'] as const;
export type AiKeyState = (typeof AI_KEY_STATES)[number];

/** The running of AI on the platform, in one collection: `kind` tells usage, key and setting rows apart. */
const AiRecordModel = model(
  'AiRecord',
  new Schema({}, { collection: 'airecords', discriminatorKey: 'kind', timestamps: true }),
);

/** Tokens spent per Vietnam calendar day, model and feature. */
const usageSchema = new Schema({
  day: { type: String, required: true },
  model: { type: String, required: true },
  feature: { type: String, enum: AI_FEATURES, required: true },
  calls: { type: Number, default: 0 },
  inputTokens: { type: Number, default: 0 },
  outputTokens: { type: Number, default: 0 },
  // Kept at the price of the day, so a later price change does not rewrite past costs.
  costUsd: { type: Number, default: 0 },
});
usageSchema.index({ day: 1, model: 1, feature: 1 }, { unique: true, partialFilterExpression: { kind: 'usage' } });

/** How Google last answered each API key. Only a hash and the last characters are kept, never the key. */
const keySchema = new Schema({
  fingerprint: { type: String, required: true },
  last4: { type: String, required: true },
  state: { type: String, enum: AI_KEY_STATES, required: true },
  message: { type: String, default: null },
  seenAt: { type: Date, required: true },
});
keySchema.index({ fingerprint: 1 }, { unique: true, partialFilterExpression: { kind: 'key' } });

/** A single row: the platform's AI settings. */
const settingSchema = new Schema({ monthlyBudgetVnd: { type: Number, default: null } });
settingSchema.index({ kind: 1 }, { unique: true, partialFilterExpression: { kind: 'setting' } });

export const AiTokenUsageModel = AiRecordModel.discriminator('AiTokenUsage', usageSchema, 'usage');
export const AiKeyStatusModel = AiRecordModel.discriminator('AiKeyStatus', keySchema, 'key');
export const AiSettingModel = AiRecordModel.discriminator('AiSetting', settingSchema, 'setting');
