import { ClientSession, Types } from 'mongoose';
import { ContractModel } from '../../models/contract.model';
import { SubscriptionPeriodModel } from '../../models/subscription.model';

interface ContractChargedRun {
  _id: Types.ObjectId;
  contractId?: Types.ObjectId | null;
  kind: string;
  units?: number | null;
  planUnits?: number | null;
  periodId?: Types.ObjectId | null;
}

export function findContractBilling(orgId: string, contractId: string, session: ClientSession | null = null) {
  return ContractModel.findOne({ _id: contractId, orgId }).select('+paidReview +reviewChat').session(session);
}

export function reviewChatLeft(reviewChat?: { allowance?: number; used?: number; reserved?: number } | null) {
  const allowance = reviewChat?.allowance ?? 0;
  const used = reviewChat?.used ?? 0;
  const reserved = reviewChat?.reserved ?? 0;
  return { allowance, used, reserved, available: Math.max(0, allowance - used - reserved) };
}

export async function settleContractCharge(run: ContractChargedRun, success: boolean, session: ClientSession) {
  const units = run.units ?? 1;
  if (run.kind === 'chat') {
    await ContractModel.updateOne(
      { _id: run.contractId },
      { $inc: { 'reviewChat.reserved': -units, ...(success ? { 'reviewChat.used': units } : {}) } },
      { session },
    );
    return;
  }
  if (run.planUnits && run.periodId)
    await SubscriptionPeriodModel.updateOne(
      { _id: run.periodId },
      { $inc: { analysisReserved: -run.planUnits, ...(success ? { analysisUsed: run.planUnits } : {}) } },
      { session },
    );
  await ContractModel.updateOne(
    { _id: run.contractId, 'paidReview.status': 'reserved', 'paidReview.runId': run._id },
    success
      ? { $set: { 'paidReview.status': 'consumed' } }
      : { $set: { 'paidReview.status': 'available' }, $unset: { 'paidReview.runId': '' } },
    { session },
  );
}
