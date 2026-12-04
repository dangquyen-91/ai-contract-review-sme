import mongoose from 'mongoose';
import { env } from '../../config/env';
import { AppError } from '../../errors/AppError';
import { ContractModel } from '../../models/contract.model';
import { ContractVersionModel } from '../../models/contractVersion.model';
import { PaymentModel, isReplaceableOrder } from '../../models/payment.model';
import { UserModel } from '../../models/user.model';
import { requireReviewCost } from './reviewCost';
import { getSubscription, lockSubscriptionOrganization } from './subscription.service';
import { assertAccountReviewPolicy } from '../contract/personalReviewPolicy';
import { reviewChatLeft } from './contractCharge';

export async function contractReviewQuote(userId: string, orgId: string, contractId: string) {
  const user = await UserModel.findOne({ _id: userId, isActive: true, platformRole: null });
  if (!user || user.id !== orgId)
    throw AppError.forbidden('Thanh toán từng hợp đồng chỉ dành cho tài khoản cá nhân.');
  const contract = await ContractModel.findOne({ _id: contractId, orgId, uploadedBy: userId }).select(
    '+paidReview +reviewChat',
  );
  if (!contract) throw AppError.notFound('Không tìm thấy hợp đồng.');
  if (!contract.type && contract.classification?.outcome !== 'supported')
    throw AppError.conflict('Hãy xác nhận loại hợp đồng trước khi thanh toán.');
  const type = contract.type ?? contract.classification?.type;
  if (!type) throw AppError.conflict('Chưa xác định được loại hợp đồng.');
  assertAccountReviewPolicy(true, type, contract.ourParty ?? contract.classification?.ourParty);
  const version = await ContractVersionModel.findOne({ contractId }).sort({ versionNumber: -1 });
  if (!version) throw AppError.notFound('Không tìm thấy phiên bản hợp đồng.');
  const cost = requireReviewCost(version);
  const subscription = await getSubscription(userId, orgId);
  const paidReview = contract.paidReview;
  // Unused paid units (for this version or carried from an earlier one) count first,
  // then the plan's remaining units; only the shortfall is paid.
  const paidSource = paidReview?.status === 'available' ? paidReview : null;
  const paidUnits = paidSource?.units ?? 0;
  const planUnits = Math.min(subscription.analysis.available, Math.max(0, cost.units - paidUnits));
  const shortfallUnits = Math.max(0, cost.units - paidUnits - planUnits);
  const spent =
    paidReview?.status === 'reserved' ||
    (paidReview?.status === 'consumed' && String(paidReview.versionId) === version.id);
  const pending = await PaymentModel.findOne({ orgId, isOpen: true }).select(
    'orderCode paidAt paymentLinkId providerError',
  );
  // An abandoned unpaid order is replaced by a new checkout instead of blocking it.
  const blocking = pending && !isReplaceableOrder(pending) ? pending : null;
  return {
    contractId,
    versionId: version.id,
    pageCount: cost.pageCount!,
    units: cost.units,
    paidUnits,
    planUnits,
    shortfallUnits,
    topsUpPaidReview: Boolean(paidSource),
    unitPrice: env.PERSONAL_REVIEW_PRICE_PER_UNIT,
    amount: shortfallUnits * env.PERSONAL_REVIEW_PRICE_PER_UNIT,
    currency: 'VND',
    availableUnits: subscription.analysis.available,
    // Reviews are no longer sold one contract at a time: a free plan upgrades, a paid
    // plan buys a top-up pack. Paid reviews already stored on a contract are still used.
    canPurchase: false,
    upgradeRequired: !spent && shortfallUnits > 0,
    paidPlan: (subscription.plan?.price ?? 0) > 0,
    purchaseStatus: spent ? paidReview!.status : paidSource && shortfallUnits === 0 ? 'available' : null,
    openOrderCode: blocking?.orderCode ?? null,
    replacesOrderCode: pending && !blocking ? pending.orderCode : null,
    // Chat included with a new purchase, and what earlier purchases have left.
    includedChat: env.PERSONAL_REVIEW_CHAT_ALLOWANCE,
    contractChat: reviewChatLeft(contract.reviewChat),
  };
}

export async function activateContractReviewPurchase(order: InstanceType<typeof PaymentModel>) {
  if (
    !order.contractId ||
    !order.versionId ||
    !order.pageCount ||
    !order.reviewUnits ||
    !order.paidAt
  )
    throw AppError.conflict('Thông tin thanh toán hợp đồng chưa đầy đủ.');
  return mongoose.connection.transaction(async (session) => {
    await lockSubscriptionOrganization(order.orgId.toString(), session);
    const version = await ContractVersionModel.findOne({
      _id: order.versionId,
      contractId: order.contractId,
    }).session(session);
    const contract = await ContractModel.findOne({
      _id: order.contractId,
      orgId: order.orgId,
      uploadedBy: order.createdBy,
    })
      .select('+paidReview')
      .session(session);
    if (!version || !contract)
      throw AppError.conflict('Không tìm thấy phiên bản hợp đồng đã thanh toán.');
    const paidReview = contract.paidReview;
    if (paidReview?.orderCodes.includes(order.orderCode)) return;
    if (order.topsUpPaidReview) {
      // Top-up for a longer new version: move the earlier paid review onto it.
      if (paidReview?.status !== 'available')
        throw AppError.conflict('Lượt rà soát đã thanh toán trước không còn khả dụng.');
      await ContractModel.updateOne(
        { _id: contract._id, 'paidReview.status': 'available' },
        {
          $set: {
            'paidReview.versionId': order.versionId,
            'paidReview.pageCount': order.pageCount,
            'paidReview.units': order.reviewUnits,
          },
          $inc: { 'paidReview.amount': order.amount },
          $push: { 'paidReview.orderCodes': order.orderCode },
        },
        { session },
      );
      return;
    }
    if (paidReview && paidReview.status !== 'consumed')
      throw AppError.conflict('Hợp đồng đã có lượt rà soát đã thanh toán chưa sử dụng.');
    if (paidReview && String(paidReview.versionId) === String(order.versionId))
      throw AppError.conflict('Phiên bản hợp đồng đã được thanh toán bằng đơn khác.');
    await ContractModel.updateOne(
      { _id: contract._id },
      {
        $set: {
          paidReview: {
            versionId: order.versionId,
            pageCount: order.pageCount,
            units: order.reviewUnits,
            amount: order.amount,
            status: 'available',
            orderCodes: [order.orderCode],
          },
        },
        $inc: { 'reviewChat.allowance': env.PERSONAL_REVIEW_CHAT_ALLOWANCE },
      },
      { session },
    );
  });
}
