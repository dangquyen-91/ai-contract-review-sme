import { AppError } from '../../errors/AppError';
import { escapeRegExp } from '../../utils/regex';
import { PaymentModel } from '../../models/payment.model';
import {
  PlanModel,
  TopUpPackCode,
  TopUpPackModel,
  TrialPlanModel,
} from '../../models/subscription.model';

/** Granted by the system once per organization owner; never sold, but its length and limits are managed. */
export const BUSINESS_TRIAL_CODE = 'business_trial';
/** The free personal plan every personal account falls back to each month. */
export const FREE_PLAN_CODE = 'personal_free';

// payOS needs a positive amount; this matches the smallest upgrade charge.
export const MIN_PAID_PRICE = 2000;
const PLAN_FIELDS = ['name', 'price', 'analysisLimit', 'draftingLimit', 'chatLimit', 'memberLimit', 'expertSupport'] as const;
const PACK_FIELDS = ['name', 'units', 'price'] as const;
const TRIAL_FIELDS = ['durationDays', 'analysisLimit', 'draftingLimit', 'chatLimit', 'memberLimit'] as const;

export type NewPlan = {
  code: string;
  name: string;
  audience: 'personal' | 'business';
  price: number;
  analysisLimit: number;
  draftingLimit: number;
  chatLimit: number;
  memberLimit: number;
  expertSupport: boolean;
};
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
export type TrialChanges = Partial<{
  durationDays: number;
  analysisLimit: number;
  draftingLimit: number;
  chatLimit: number;
  memberLimit: number;
}>;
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

/** Every plan and top-up pack with the number of orders that currently lock it, and the business trial. */
export async function listPlanCatalog(now = new Date()) {
  const [plans, packs, locks, trial] = await Promise.all([
    PlanModel.find({ code: { $ne: BUSINESS_TRIAL_CODE } }).sort({ audience: 1, price: 1 }).select('-__v').lean(),
    TopUpPackModel.find().sort({ audience: 1, kind: 1, price: 1 }).select('-__v').lean(),
    PaymentModel.aggregate<{ _id: string; count: number }>([
      { $match: { isOpen: true, $or: [{ expiresAt: { $gt: now } }, { paidAt: { $ne: null } }] } },
      { $group: { _id: { $ifNull: ['$packCode', '$planCode'] }, count: { $sum: 1 } } },
    ]),
    TrialPlanModel.findOne({ code: BUSINESS_TRIAL_CODE }).select('-__v').lean(),
  ]);
  const openCount = new Map(locks.map((row) => [row._id, row.count]));
  return {
    plans: plans.map((plan) => ({ ...plan, openOrders: openCount.get(plan.code) ?? 0 })),
    topUpPacks: packs.map((pack) => ({ ...pack, openOrders: openCount.get(pack.code) ?? 0 })),
    trial,
  };
}

/**
 * Changes the length and limits of the business trial. Only organizations created afterwards
 * get the new values; a trial already running keeps the one it started with.
 */
export async function updateBusinessTrial(updatedAt: Date, changes: TrialChanges) {
  const trial = await TrialPlanModel.findOne({ code: BUSINESS_TRIAL_CODE }).lean();
  if (!trial) throw AppError.notFound('Chưa khởi tạo gói dùng thử. Vui lòng khởi động lại máy chủ.');
  const changed = diff(trial as Record<string, unknown>, changes, TRIAL_FIELDS);
  if (!Object.keys(changed).length) return { trial, changes: changed };
  const next = { ...trial, ...changes };
  if (next.analysisLimit + (next.draftingLimit ?? 0) + next.chatLimit < 1)
    throw AppError.badRequest('Gói dùng thử cần ít nhất 1 lượt rà soát, soạn hoặc chat.');
  const set = Object.fromEntries(Object.keys(changed).map((field) => [field, (changes as Record<string, unknown>)[field]]));
  const updated = await TrialPlanModel.findOneAndUpdate(
    { code: BUSINESS_TRIAL_CODE, updatedAt },
    { $set: set },
    { new: true, runValidators: true },
  )
    .select('-__v')
    .lean();
  if (!updated) throw stalePlan();
  return { trial: updated, changes: changed };
}

const SAME_PRICE = 'Mỗi gói cùng loại tài khoản phải có giá khác nhau, vì hệ thống dựa vào giá để xác định nâng hay hạ gói.';
const NAME_TAKEN = 'Tên gói này đã được dùng. Vui lòng chọn tên khác.';
const sameName = (name: string) => new RegExp(`^${escapeRegExp(name.trim())}$`, 'i');

/** Price and limit rules shared by new and edited plans. */
async function assertPlanRules(code: string, next: Required<PlanChanges> & { audience: string }) {
  if (code === FREE_PLAN_CODE) {
    if (next.price !== 0) throw AppError.badRequest('Gói miễn phí phải giữ giá 0 đồng.');
  } else if (next.price < MIN_PAID_PRICE) {
    throw AppError.badRequest(`Giá gói trả phí tối thiểu ${MIN_PAID_PRICE.toLocaleString('vi-VN')} đồng.`);
  }
  if (next.audience === 'personal') {
    if (next.memberLimit !== 1) throw AppError.badRequest('Gói cá nhân chỉ có 1 thành viên.');
    // The startup seed restores a personal drafting limit of 0 to the default.
    if (next.draftingLimit < 1) throw AppError.badRequest('Gói cá nhân cần ít nhất 1 lượt soạn hợp đồng.');
  }
  // Upgrades, downgrades and the upgrade credit compare plan prices within one audience.
  if (await PlanModel.exists({ audience: next.audience, price: next.price, code: { $ne: code } }))
    throw AppError.badRequest(SAME_PRICE);
  if (await PlanModel.exists({ name: sameName(next.name), code: { $ne: code } })) throw AppError.conflict(NAME_TAKEN, 'PLAN_NAME_TAKEN');
}

const lockedPlan = () =>
  AppError.conflict(
    'Đang có đơn thanh toán chưa hoàn tất cho gói này. Vui lòng thử lại khi đơn đã được thanh toán hoặc hết hạn.',
    'PLAN_PAYMENT_IN_PROGRESS',
  );
const stalePlan = () => AppError.conflict('Gói vừa được cập nhật. Vui lòng tải lại trước khi sửa.');

/** Adds a paid plan to the price list; it is on sale at once. */
export async function createPlan(input: NewPlan) {
  if (input.code === BUSINESS_TRIAL_CODE || (await PlanModel.exists({ code: input.code })))
    throw AppError.conflict('Mã gói này đã tồn tại. Vui lòng chọn mã khác.', 'PLAN_CODE_TAKEN');
  if (input.price <= 0)
    throw AppError.badRequest(`Giá gói trả phí tối thiểu ${MIN_PAID_PRICE.toLocaleString('vi-VN')} đồng.`);
  await assertPlanRules(input.code, input);
  try {
    const created = await PlanModel.create({ ...input, currency: 'VND', isActive: true });
    return created.toObject({ versionKey: false });
  } catch (error) {
    if ((error as { code?: number }).code === 11000)
      throw AppError.conflict('Mã gói này đã tồn tại. Vui lòng chọn mã khác.', 'PLAN_CODE_TAKEN');
    throw error;
  }
}

/** Changes the price, limits or name of a plan; paid periods keep the plan they bought. */
export async function updatePlan(code: string, updatedAt: Date, changes: PlanChanges, now = new Date()) {
  const plan = await PlanModel.findOne({ code }).lean();
  if (!plan) throw AppError.notFound('Không tìm thấy gói dịch vụ.');
  const changed = diff(plan as Record<string, unknown>, changes, PLAN_FIELDS);
  if (!Object.keys(changed).length) return { plan, changes: changed };
  const next = { ...plan, ...changes } as Required<PlanChanges> & { audience: string };
  await assertPlanRules(code, next);
  if (await PaymentModel.exists(openOrders('planCode', code, now))) throw lockedPlan();
  const set = Object.fromEntries(Object.keys(changed).map((field) => [field, (changes as Record<string, unknown>)[field]]));
  const updated = await PlanModel.findOneAndUpdate({ code, updatedAt }, { $set: set }, { new: true, runValidators: true })
    .select('-__v')
    .lean();
  if (!updated) throw stalePlan();
  return { plan: updated, changes: changed };
}

/**
 * Takes a plan off sale or puts it back. The free personal plan stays on sale, and each
 * audience keeps at least one paid plan on sale so accounts can still buy one.
 */
export async function setPlanStatus(code: string, updatedAt: Date, isActive: boolean, now = new Date()) {
  const plan = await PlanModel.findOne({ code }).lean();
  if (!plan) throw AppError.notFound('Không tìm thấy gói dịch vụ.');
  if ((plan.isActive !== false) === isActive) return { plan, changed: false };
  if (!isActive) {
    if (code === FREE_PLAN_CODE) throw AppError.badRequest('Gói miễn phí cá nhân không thể ngừng bán.');
    const onSale = await PlanModel.exists({
      audience: plan.audience,
      code: { $ne: code },
      price: { $gt: 0 },
      isActive: { $ne: false },
    });
    if (!onSale)
      throw AppError.conflict('Cần giữ ít nhất một gói trả phí đang bán cho loại tài khoản này.', 'LAST_PLAN_ON_SALE');
    if (await PaymentModel.exists(openOrders('planCode', code, now))) throw lockedPlan();
  }
  const updated = await PlanModel.findOneAndUpdate({ code, updatedAt }, { $set: { isActive } }, { new: true, runValidators: true })
    .select('-__v')
    .lean();
  if (!updated) throw stalePlan();
  return { plan: updated, changed: true };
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
