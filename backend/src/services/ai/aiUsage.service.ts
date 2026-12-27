import { AsyncLocalStorage } from 'async_hooks';
import { createHash } from 'crypto';
import { ApiError } from '@google/genai';
import mongoose from 'mongoose';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { AiFeature, AiKeyState, AiKeyStatusModel, AiTokenUsageModel } from '../../models/aiUsage.model';
import { AI_PRICES } from './aiPricing.data';

const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;
const OK_WRITE_INTERVAL_MS = 60_000;

/** The calendar day in Vietnam, as YYYY-MM-DD. */
export const vietnamDay = (at: Date) => new Date(at.getTime() + VIETNAM_OFFSET_MS).toISOString().slice(0, 10);

const scope = new AsyncLocalStorage<AiFeature>();
/** Every AI call made inside `task` is counted for this feature. */
export const withAiFeature = <T>(feature: AiFeature, task: () => T): T => scope.run(feature, task);
export const currentAiFeature = (): AiFeature => scope.getStore() ?? 'other';

export interface TokenCount {
  input: number;
  cachedInput?: number;
  output: number;
}

export function tokenCostUsd(model: string, { input, cachedInput = 0, output }: TokenCount) {
  const price = AI_PRICES[model];
  if (!price) return 0;
  return ((input - cachedInput) * price.input + cachedInput * price.cachedInput + output * price.output) / 1_000_000;
}

// Counting never delays or fails the AI call it describes.
const inBackground = (what: string, write: () => Promise<unknown>) => {
  if (mongoose.connection.readyState !== 1) return Promise.resolve();
  return write().then(
    () => undefined,
    (error) => {
      logger.warn(`Could not record ${what}`, { error: error instanceof Error ? error.message : String(error) });
    },
  );
};

export function recordTokens(model: string, tokens: TokenCount, feature = currentAiFeature(), now = new Date()): Promise<void> {
  if (!tokens.input && !tokens.output) return Promise.resolve();
  const add = () =>
    AiTokenUsageModel.updateOne(
      { day: vietnamDay(now), model, feature },
      { $inc: { calls: 1, inputTokens: tokens.input, outputTokens: tokens.output, costUsd: tokenCostUsd(model, tokens) } },
      { upsert: true },
    );
  // Two first calls of the day can both try to insert the row; the loser then finds it.
  return inBackground('AI token usage', () =>
    add().catch((error) => {
      if ((error as { code?: number }).code === 11000) return add();
      throw error;
    }),
  );
}

export const keyFingerprint = (key: string) => createHash('sha256').update(key).digest('hex').slice(0, 16);

/** What an error says about the API key, or null when it says nothing (a bad request, an outage…). */
export function keyStateOf(error: unknown): Exclude<AiKeyState, 'ok'> | null {
  if (!(error instanceof ApiError) && !(error instanceof Error && error.name === 'ApiError')) return null;
  const { status, message } = error as ApiError;
  if (status === 429) return 'limited';
  if (status === 401 || status === 403 || (status === 400 && /api key/i.test(message))) return 'invalid';
  return null;
}

/** Google's own sentence out of the JSON it answers with. */
function googleMessage(error: unknown) {
  const raw = error instanceof Error ? error.message : String(error);
  try {
    return String(JSON.parse(raw)?.error?.message ?? raw).slice(0, 300);
  } catch {
    return raw.slice(0, 300);
  }
}

let lastOkWrite = 0;

export function recordKeyState(
  state: AiKeyState,
  error?: unknown,
  now = new Date(),
  { keepLimited = false } = {},
): Promise<void> {
  const key = env.GEMINI_API_KEY;
  if (!key) return Promise.resolve();
  if (state === 'ok' && !keepLimited && now.getTime() - lastOkWrite < OK_WRITE_INTERVAL_MS) return Promise.resolve();
  if (!keepLimited) lastOkWrite = state === 'ok' ? now.getTime() : 0;
  const fingerprint = keyFingerprint(key);
  return inBackground('the AI key status', async () => {
    if (keepLimited && (await AiKeyStatusModel.exists({ fingerprint, state: 'limited' }))) return;
    await AiKeyStatusModel.updateOne(
      { fingerprint },
      { $set: { last4: key.length > 12 ? key.slice(-4) : '****', state, message: error === undefined ? null : googleMessage(error), seenAt: now } },
      { upsert: true },
    );
  });
}

/** Runs one Gemini call and notes what its outcome says about the API key. */
export async function trackKey<T>(call: () => Promise<T>): Promise<T> {
  try {
    const result = await call();
    void recordKeyState('ok');
    return result;
  } catch (error) {
    const state = keyStateOf(error);
    if (state) void recordKeyState(state, error);
    throw error;
  }
}
