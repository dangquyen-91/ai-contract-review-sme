import { ApiError, GoogleGenAI, Schema } from '@google/genai';
import { env } from '../../config/env';
import { AppError } from '../../errors/AppError';
import { keepResponse, readStoredResponse, storedResponseSlot } from './llmResponseStore.service';

export const isLlmConfigured = Boolean(env.GEMINI_API_KEY);

const client = env.GEMINI_API_KEY ? new GoogleGenAI({ apiKey: env.GEMINI_API_KEY }) : null;

export interface GenerateJsonOptions {
  accept?: (response: unknown) => boolean;
}

export async function generateJson(
  prompt: string,
  responseSchema?: Schema,
  signal?: AbortSignal,
  { accept = () => true }: GenerateJsonOptions = {},
): Promise<unknown> {
  if (!client) {
    throw AppError.internal('Dịch vụ AI chưa được cấu hình.');
  }

  const slot = storedResponseSlot(env.GEMINI_MODEL, prompt, responseSchema);
  const stored = slot ? await readStoredResponse(slot) : undefined;
  if (stored !== undefined && accept(stored)) return stored;

  const parsed = await requestJson(client, prompt, responseSchema, signal);
  return slot && accept(parsed) ? keepResponse(slot, env.GEMINI_MODEL, parsed, stored !== undefined) : parsed;
}

async function requestJson(
  ai: GoogleGenAI,
  prompt: string,
  responseSchema: Schema | undefined,
  signal: AbortSignal | undefined,
): Promise<unknown> {
  const response = await ai.models.generateContent({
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
  });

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

  const response = await client.models.generateContent({
    model: env.GEMINI_MODEL,
    contents: prompt,
    config: {
      ...(systemInstruction ? { systemInstruction } : {}),
      abortSignal: signal,
      httpOptions: {
        retryOptions: { attempts: 3, initialDelay: 1, maxDelay: 5 },
      },
    },
  });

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

  const stream = await client.models.generateContentStream({
    model: env.GEMINI_MODEL,
    contents: prompt,
    config: {
      ...(systemInstruction ? { systemInstruction } : {}),
      abortSignal: signal,
      httpOptions: {
        retryOptions: { attempts: 3, initialDelay: 1, maxDelay: 5 },
      },
    },
  });

  for await (const chunk of stream) {
    if (chunk.text) yield chunk.text;
  }
}

const EMBED_BATCH_SIZE = 100;

export type EmbeddingTaskType = 'RETRIEVAL_QUERY' | 'RETRIEVAL_DOCUMENT';

interface EmbedOptions {
  taskType: EmbeddingTaskType;
  outputDimensionality?: number;
  signal?: AbortSignal;
  retryAttempts?: number;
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
  { taskType, outputDimensionality, signal, retryAttempts = 3 }: EmbedOptions,
): Promise<number[][]> {
  if (!client) {
    throw AppError.internal('Dịch vụ AI chưa được cấu hình.');
  }

  const vectors: number[][] = [];
  for (let start = 0; start < texts.length; start += EMBED_BATCH_SIZE) {
    const batch = texts.slice(start, start + EMBED_BATCH_SIZE);
    const response = await client.models.embedContent({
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
    });

    const embeddings = response.embeddings ?? [];
    if (embeddings.length !== batch.length || embeddings.some((e) => !e.values?.length)) {
      throw AppError.internal('AI trả về kết quả không đầy đủ. Vui lòng thử lại.');
    }
    vectors.push(...embeddings.map((e) => e.values as number[]));
  }

  return vectors;
}
