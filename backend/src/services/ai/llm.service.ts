import { ApiError, GenerateContentResponseUsageMetadata, GoogleGenAI, Schema } from '@google/genai';
import { env } from '../../config/env';
import { AppError } from '../../errors/AppError';
import { keyStateOf, recordKeyState, recordTokens, trackKey } from './aiUsage.service';
import { AiFeature } from '../../models/aiUsage.model';
import { keepResponse, readStoredResponse, storedResponseSlot } from './llmResponseStore.service';

export const isLlmConfigured = Boolean(env.GEMINI_API_KEY);

const client = env.GEMINI_API_KEY ? new GoogleGenAI({ apiKey: env.GEMINI_API_KEY }) : null;

export interface GenerateJsonOptions {
  accept?: (response: unknown) => boolean;
  // What the tokens are counted for; defaults to the surrounding withAiFeature scope.
  feature?: AiFeature;
}

function countUsage(usage: GenerateContentResponseUsageMetadata | undefined, feature?: AiFeature) {
  void recordTokens(
    env.GEMINI_MODEL,
    {
      input: usage?.promptTokenCount ?? 0,
      cachedInput: usage?.cachedContentTokenCount ?? 0,
      output: (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0),
    },
    feature,
  );
}

export async function generateJson(
  prompt: string,
  responseSchema?: Schema,
  signal?: AbortSignal,
  { accept = () => true, feature }: GenerateJsonOptions = {},
): Promise<unknown> {
  if (!client) {
    throw AppError.internal('Dịch vụ AI chưa được cấu hình.');
  }

  const slot = storedResponseSlot(env.GEMINI_MODEL, prompt, responseSchema);
  const stored = slot ? await readStoredResponse(slot) : undefined;
  if (stored !== undefined && accept(stored)) return stored;

  const parsed = await requestJson(client, prompt, responseSchema, signal, feature);
  return slot && accept(parsed) ? keepResponse(slot, parsed, stored !== undefined) : parsed;
}

async function requestJson(
  ai: GoogleGenAI,
  prompt: string,
  responseSchema: Schema | undefined,
  signal: AbortSignal | undefined,
  feature: AiFeature | undefined,
): Promise<unknown> {
  const response = await trackKey(() => ai.models.generateContent({
    model: env.GEMINI_MODEL,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      ...(responseSchema ? { responseSchema } : {}),
      abortSignal: signal,
      httpOptions: {
        retryOptions: { attempts: 3, initialDelay: 1, maxDelay: 5 },
      },
    },
  }));
  countUsage(response.usageMetadata, feature);

  const text = response.text;
  if (!text) {
    throw AppError.internal('AI không trả về kết quả. Vui lòng thử lại.');
  }

  try {
    return JSON.parse(text);
  } catch {
    throw AppError.internal('AI trả về kết quả không hợp lệ. Vui lòng thử lại.');
  }
}

export async function generateText(
  prompt: string,
  systemInstruction?: string,
  signal?: AbortSignal,
): Promise<string> {
  if (!client) {
    throw AppError.internal('Dịch vụ AI chưa được cấu hình.');
  }

  const ai = client;
  const response = await trackKey(() => ai.models.generateContent({
    model: env.GEMINI_MODEL,
    contents: prompt,
    config: {
      ...(systemInstruction ? { systemInstruction } : {}),
      abortSignal: signal,
      httpOptions: {
        retryOptions: { attempts: 3, initialDelay: 1, maxDelay: 5 },
      },
    },
  }));
  countUsage(response.usageMetadata);

  const text = response.text;
  if (!text) {
    throw AppError.internal('AI không trả về kết quả. Vui lòng thử lại.');
  }
  return text;
}

export async function* generateTextStream(
  prompt: string,
  systemInstruction?: string,
  signal?: AbortSignal,
): AsyncGenerator<string> {
  if (!client) {
    throw AppError.internal('Dịch vụ AI chưa được cấu hình.');
  }

  const ai = client;
  const stream = await trackKey(() => ai.models.generateContentStream({
    model: env.GEMINI_MODEL,
    contents: prompt,
    config: {
      ...(systemInstruction ? { systemInstruction } : {}),
      abortSignal: signal,
      httpOptions: {
        retryOptions: { attempts: 3, initialDelay: 1, maxDelay: 5 },
      },
    },
  }));

  // Each chunk carries the running total; a stream the reader leaves early still cost what it sent.
  let usage: GenerateContentResponseUsageMetadata | undefined;
  try {
    for await (const chunk of stream) {
      usage = chunk.usageMetadata ?? usage;
      if (chunk.text) yield chunk.text;
    }
  } finally {
    countUsage(usage);
  }
}

const EMBED_BATCH_SIZE = 100;
const CHARS_PER_TOKEN = 2.5;

export const estimateTokens = (texts: string[]) =>
  Math.ceil(texts.reduce((sum, text) => sum + text.length, 0) / CHARS_PER_TOKEN);

export type EmbeddingTaskType = 'RETRIEVAL_QUERY' | 'RETRIEVAL_DOCUMENT';

interface EmbedOptions {
  taskType: EmbeddingTaskType;
  outputDimensionality?: number;
  signal?: AbortSignal;
  retryAttempts?: number;
  feature?: AiFeature;
}

export interface RateLimitInfo {
  retryAfterMs?: number;
  dailyQuota: boolean;
}

function parseDurationMs(value: unknown): number | undefined {
  const match = typeof value === 'string' ? value.match(/^(\d+(?:\.\d+)?)s$/) : null;
  return match ? Math.ceil(Number(match[1]) * 1000) : undefined;
}

export function rateLimitInfoOf(err: unknown): RateLimitInfo | null {
  const isApiError = err instanceof ApiError || (err instanceof Error && err.name === 'ApiError');
  if (!isApiError || (err as ApiError).status !== 429) return null;
  let details: Record<string, unknown>[] = [];
  try {
    details = (JSON.parse(err.message)?.error?.details ?? []) as Record<string, unknown>[];
  } catch {
    details = [];
  }
  const retryInfo = details.find((d) => String(d['@type']).endsWith('RetryInfo'));
  const violations = details
    .filter((d) => String(d['@type']).endsWith('QuotaFailure'))
    .flatMap((d) => (d.violations ?? []) as Record<string, unknown>[]);
  return {
    retryAfterMs: parseDurationMs(retryInfo?.retryDelay),
    dailyQuota: violations.some((v) => /PerDay/i.test(String(v.quotaId ?? ''))),
  };
}

export async function embedTexts(
  texts: string[],
  { taskType, outputDimensionality, signal, retryAttempts = 3, feature }: EmbedOptions,
): Promise<number[][]> {
  if (!client) {
    throw AppError.internal('Dịch vụ AI chưa được cấu hình.');
  }

  const ai = client;
  const vectors: number[][] = [];
  for (let start = 0; start < texts.length; start += EMBED_BATCH_SIZE) {
    const batch = texts.slice(start, start + EMBED_BATCH_SIZE);
    const response = await trackKey(() => ai.models.embedContent({
      model: env.GEMINI_EMBEDDING_MODEL,
      contents: batch,
      config: {
        taskType,
        ...(outputDimensionality ? { outputDimensionality } : {}),
        abortSignal: signal,
        httpOptions: {
          retryOptions: { attempts: retryAttempts, initialDelay: 1, maxDelay: 5 },
        },
      },
    }));
    // The Gemini API does not report embedding tokens, so they are estimated from the text length.
    void recordTokens(env.GEMINI_EMBEDDING_MODEL, { input: estimateTokens(batch), output: 0 }, feature);

    const embeddings = response.embeddings ?? [];
    if (embeddings.length !== batch.length || embeddings.some((e) => !e.values?.length)) {
      throw AppError.internal('AI trả về kết quả không đầy đủ. Vui lòng thử lại.');
    }
    vectors.push(...embeddings.map((e) => e.values as number[]));
  }

  return vectors;
}

/**
 * Asks Google about the configured key and model without spending tokens. It cannot tell whether
 * the quota is used up, so a `limited` key stays limited until a real call succeeds.
 */
export async function checkLlmKey(): Promise<{ accepted: boolean }> {
  if (!client) throw AppError.badRequest('Máy chủ chưa có GEMINI_API_KEY.', 'AI_NOT_CONFIGURED');
  try {
    await client.models.get({ model: env.GEMINI_MODEL, config: { abortSignal: AbortSignal.timeout(10_000) } });
  } catch (error) {
    const state = keyStateOf(error);
    if (state) {
      await recordKeyState(state, error);
      return { accepted: false };
    }
    if (error instanceof ApiError && error.status === 404)
      throw AppError.badRequest(`Google không có mô hình ${env.GEMINI_MODEL}. Hãy kiểm tra GEMINI_MODEL trên máy chủ.`, 'AI_MODEL_NOT_FOUND');
    throw new AppError('Chưa kết nối được tới Google để kiểm tra khóa. Vui lòng thử lại.', 503);
  }
  await recordKeyState('ok', undefined, new Date(), { keepLimited: true });
  return { accepted: true };
}
