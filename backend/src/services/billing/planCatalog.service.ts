import { AppError } from '../../errors/AppError';
import { PaymentModel } from '../../models/payment.model';
import {
  PlanModel,
  TopUpPackCode,
  TopUpPackModel,
} from '../../models/subscription.model';

/** Plans a Manager can edit. The business trial is granted from code and never sold. */
export const MANAGED_PLAN_CODES = ['personal_free', 'personal_pro', 'business_starter', 'business_pro'] as const;
export type ManagedPlanCode = (typeof MANAGED_PLAN_CODES)[number];

// payOS needs a positive amount; this matches the smallest upgrade charge.
export const MIN_PAID_PRICE = 2000;
// Upgrades and downgrades compare prices, so each audience keeps its plans in this order.
const PLAN_TIERS: Record<'personal' | 'business', ManagedPlanCode[]> = {
  personal: ['personal_free', 'personal_pro'],
  business: ['business_starter', 'business_pro'],
};
const PLAN_FIELDS = ['name', 'price', 'analysisLimit', 'draftingLimit', 'chatLimit', 'memberLimit', 'expertSupport'] as const;
const PACK_FIELDS = ['name', 'units', 'price'] as const;

export type PlanChanges = Partial<{
  name: string;
  price: number;
  analysisLimit: number;
  draftingLimit: number;
  chatLimit: number;
  memberLimit: number;
  expertSupport: boolean;
}>;
export type TopUpPackChanges = Partial<{ name: string; units: number; price: number }>;
type FieldChanges = Record<string, { from: unknown; to: unknown }>;

/**
 * An order still waiting for payment, or paid but not yet activated, is settled against
 * the live price and limits, so they cannot change under it.
 */
const openOrders = (field: 'planCode' | 'packCode', code: string, now: Date) => ({
  isOpen: true,
  [field]: code,
  $or: [{ expiresAt: { $gt: now } }, { paidAt: { $ne: null } }],
});

function diff<T extends Record<string, unknown>>(before: T, changes: Partial<T>, fields: readonly (keyof T)[]) {
  const result: FieldChanges = {};
  for (const field of fields) {
    const value = changes[field];
    if (value !== undefined && value !== before[field]) result[field as string] = { from: before[field], to: value };
  }
  return result;
}

/** Every plan and top-up pack with the number of orders that currently lock it. */
export async function listPlanCatalog(now = new Date()) {
  const [plans, packs, locks] = await Promise.all([
    PlanModel.find({ code: { $in: MANAGED_PLAN_CODES } }).sort({ audience: 1, price: 1 }).select('-__v').lean(),
    TopUpPackModel.find().sort({ audience: 1, kind: 1, price: 1 }).select('-__v').lean(),
    PaymentModel.aggregate<{ _id: string; count: number }>([
      { $match: { isOpen: true, $or: [{ expiresAt: { $gt: now } }, { paidAt: { $ne: null } }] } },
      { $group: { _id: { $ifNull: ['$packCode', '$planCode'] }, count: { $sum: 1 } } },
    ]),
  ]);
  const openCount = new Map(locks.map((row) => [row._id, row.count]));
  return {
    plans: plans.map((plan) => ({ ...plan, openOrders: openCount.get(plan.code) ?? 0 })),
    topUpPacks: packs.map((pack) => ({ ...pack, openOrders: openCount.get(pack.code) ?? 0 })),
  };
}

function assertPlanRules(code: ManagedPlanCode, next: Required<PlanChanges> & { audience: string }, others: { code: string; price: number }[]) {
  if (code === 'personal_free') {
    if (next.price !== 0) throw AppError.badRequest('Gói miễn phí phải giữ giá 0 đồng.');
  } else if (next.price < MIN_PAID_PRICE) {
    throw AppError.badRequest(`Giá gói trả phí tối thiểu ${MIN_PAID_PRICE.toLocaleString('vi-VN')} đồng.`);
  }
  if (next.audience === 'personal') {
    if (next.memberLimit !== 1) throw AppError.badRequest('Gói cá nhân chỉ có 1 thành viên.');
    // The startup seed restores a personal drafting limit of 0 to the default.
    if (next.draftingLimit < 1) throw AppError.badRequest('Gói cá nhân cần ít nhất 1 lượt soạn hợp đồng.');
  }
  const tier = PLAN_TIERS[next.audience as 'personal' | 'business'];
  const prices = new Map(others.map((plan) => [plan.code, plan.price]));
  prices.set(code, next.price);
  const ordered = tier.filter((item) => prices.has(item));
  for (let index = 1; index < ordered.length; index++) {
    if (prices.get(ordered[index])! <= prices.get(ordered[index - 1])!)
      throw AppError.badRequest('Giá gói cao hơn phải lớn hơn giá gói thấp hơn cùng loại tài khoản.');
  }
}

/** Changes the price, limits or name of a plan; paid periods keep the plan they bought. */
export async function updatePlan(code: ManagedPlanCode, updatedAt: Date, changes: PlanChanges, now = new Date()) {
  const plan = await PlanModel.findOne({ code }).lean();
  if (!plan) throw AppError.notFound('Không tìm thấy gói dịch vụ.');
  const changed = diff(plan as Record<string, unknown>, changes, PLAN_FIELDS);
  if (!Object.keys(changed).length) return { plan, changes: changed };
  const next = { ...plan, ...changes } as Required<PlanChanges> & { audience: string };
  const others = await PlanModel.find({ audience: plan.audience, code: { $ne: code } }).select('code price').lean();
  assertPlanRules(code, next, others);
  if (await PaymentModel.exists(openOrders('planCode', code, now)))
    throw AppError.conflict(
      'Đang có đơn thanh toán chưa hoàn tất cho gói này. Vui lòng thử lại khi đơn đã được thanh toán hoặc hết hạn.',
      'PLAN_PAYMENT_IN_PROGRESS',
    );
  const set = Object.fromEntries(Object.keys(changed).map((field) => [field, (changes as Record<string, unknown>)[field]]));
  const updated = await PlanModel.findOneAndUpdate({ code, updatedAt }, { $set: set }, { new: true, runValidators: true })
    .select('-__v')
    .lean();
  if (!updated) throw AppError.conflict('Gói vừa được cập nhật. Vui lòng tải lại trước khi sửa.');
  return { plan: updated, changes: changed };
}

/** Changes the price, units or name of a top-up pack. */
export async function updateTopUpPack(code: TopUpPackCode, updatedAt: Date, changes: TopUpPackChanges, now = new Date()) {
  const pack = await TopUpPackModel.findOne({ code }).lean();
  if (!pack) throw AppError.notFound('Không tìm thấy gói mua thêm lượt.');
  const changed = diff(pack as Record<string, unknown>, changes, PACK_FIELDS);
  if (!Object.keys(changed).length) return { pack, changes: changed };
  if ((changes.price ?? pack.price) < MIN_PAID_PRICE)
    throw AppError.badRequest(`Giá gói mua thêm tối thiểu ${MIN_PAID_PRICE.toLocaleString('vi-VN')} đồng.`);
  if (await PaymentModel.exists(openOrders('packCode', code, now)))
    throw AppError.conflict(
      'Đang có đơn thanh toán chưa hoàn tất cho gói này. Vui lòng thử lại khi đơn đã được thanh toán hoặc hết hạn.',
      'PLAN_PAYMENT_IN_PROGRESS',
    );
  const set = Object.fromEntries(Object.keys(changed).map((field) => [field, (changes as Record<string, unknown>)[field]]));
  const updated = await TopUpPackModel.findOneAndUpdate({ code, updatedAt }, { $set: set }, { new: true, runValidators: true })
    .select('-__v')
    .lean();
  if (!updated) throw AppError.conflict('Gói vừa được cập nhật. Vui lòng tải lại trước khi sửa.');
  return { pack: updated, changes: changed };
}
