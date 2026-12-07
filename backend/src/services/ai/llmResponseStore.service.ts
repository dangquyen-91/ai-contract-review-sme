import { AsyncLocalStorage } from 'async_hooks';
import { createHash } from 'crypto';
import { Types } from 'mongoose';
import { ContractVersionModel, MAX_STORED_LLM_RESPONSES } from '../../models/contractVersion.model';
import { decryptField, encryptField } from '../../utils/fieldEncryption';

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

export async function readStoredResponse({ versionId, key }: StoredResponseSlot): Promise<unknown> {
  const version = await ContractVersionModel.findById(versionId)
    .select({ llmResponses: { $elemMatch: { key } } })
    .lean();
  const stored = version?.llmResponses?.[0]?.response;
  return stored ? JSON.parse(String(decryptField(stored))) : undefined;
}

export async function keepResponse({ versionId, key }: StoredResponseSlot, response: unknown, replace: boolean): Promise<unknown> {
  const encrypted = encryptField(JSON.stringify(response));
  if (replace) {
    await ContractVersionModel.updateOne(
      { _id: versionId, 'llmResponses.key': key },
      { $set: { 'llmResponses.$.response': encrypted } },
    );
    return response;
  }
  await ContractVersionModel.updateOne(
    { _id: versionId, 'llmResponses.key': { $ne: key } },
    { $push: { llmResponses: { $each: [{ key, response: encrypted }], $slice: -MAX_STORED_LLM_RESPONSES } } },
  );
  return (await readStoredResponse({ versionId, key })) ?? response;
}
