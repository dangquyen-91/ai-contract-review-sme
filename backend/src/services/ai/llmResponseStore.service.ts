import { AsyncLocalStorage } from 'async_hooks';
import { createHash } from 'crypto';
import { Types } from 'mongoose';
import { LlmResponseModel } from '../../models/llmResponse.model';

interface StoreScope {
  versionId: Types.ObjectId;
}

export interface StoredResponseSlot {
  versionId: Types.ObjectId;
  key: string;
}

const scope = new AsyncLocalStorage<StoreScope>();

export function withStoredLlmResponses<T>(versionId: string, task: () => Promise<T>): Promise<T> {
  return scope.run({ versionId: new Types.ObjectId(versionId) }, task);
}

export function storedResponseSlot(model: string, prompt: string, responseSchema: unknown): StoredResponseSlot | null {
  const current = scope.getStore();
  if (!current) return null;
  const key = createHash('sha256').update(JSON.stringify([model, responseSchema ?? null, prompt])).digest('hex');
  return { versionId: current.versionId, key };
}

export async function readStoredResponse(slot: StoredResponseSlot): Promise<unknown> {
  const stored = await LlmResponseModel.findOne(slot).select('response').lean();
  return stored ? JSON.parse(stored.response) : undefined;
}

const isDuplicateKey = (err: unknown) => (err as { code?: number })?.code === 11000;

export async function keepResponse(slot: StoredResponseSlot, model: string, response: unknown, replace: boolean): Promise<unknown> {
  const serialized = JSON.stringify(response);
  if (replace) {
    await LlmResponseModel.updateOne(slot, { $set: { model, response: serialized } }, { upsert: true });
    return response;
  }
  const stored = await LlmResponseModel.findOneAndUpdate(
    slot,
    { $setOnInsert: { model, response: serialized } },
    { upsert: true, new: true },
  )
    .select('response')
    .lean()
    .catch(async (err) => {
      if (!isDuplicateKey(err)) throw err;
      return LlmResponseModel.findOne(slot).select('response').lean();
    });
  return stored ? JSON.parse(stored.response) : response;
}
