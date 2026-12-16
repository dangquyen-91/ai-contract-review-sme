import mongoose, { ClientSession, Types } from 'mongoose';
import { AppError } from '../../errors/AppError';
import { OrganizationModel } from '../../models/organization.model';
import { OrganizationInvitationModel } from '../../models/organizationInvitation.model';
import { UserModel } from '../../models/user.model';
import { MembershipModel } from '../../models/membership.model';
import { countMembers, findMembership } from '../identity/account.service';
import {
  SubscriptionModel,
  PlanModel,
  PlanCode,
  SubscriptionPeriodModel,
  UsageRunModel,
} from '../../models/subscription.model';
import { readUsageCounter, unusedBonus } from './usagePolicy';
import { REVIEW_PAGES_PER_UNIT } from './reviewCost';
import { env } from '../../config/env';
import { addSubscriptionMonth, vietnamCalendarMonth } from '../../utils/subscriptionPeriods';
import { findBillingAccount } from './billingAccount.service';
import { settleContractCharge } from './contractCharge';
import { PaymentModel } from '../../models/payment.model';

export const DEFAULT_PLANS = [
  {
    code: 'personal_free',
    name: 'Personal Free',
    audience: 'personal',
    price: 0,
    currency: 'VND',
    analysisLimit: 3,
    draftingLimit: 3,
    chatLimit: 10,
    memberLimit: 1,
    expertSupport: false,
  },
  {
    code: 'personal_pro',
    name: 'Personal Pro',
    audience: 'personal',
    price: 99000,
    currency: 'VND',
    analysisLimit: 30,
    draftingLimit: 30,
    chatLimit: 200,
    memberLimit: 1,
    expertSupport: true,
  },
  {
    code: 'business_starter',
    name: 'Business Starter',
    audience: 'business',
    price: 499000,
    currency: 'VND',
    analysisLimit: 200,
    draftingLimit: 50,
    chatLimit: 500,
    memberLimit: 5,
    expertSupport: true,
  },
  {
    code: 'business_pro',
    name: 'Business Pro',
    audience: 'business',
    price: 999000,
    currency: 'VND',
    analysisLimit: 600,
    draftingLimit: 150,
    chatLimit: 1500,
    memberLimit: 15,
    expertSupport: true,
  },
] as const;

const FREE_BUSINESS_MEMBER_LIMIT = 3;

// A new organization can try AI features before paying: 7 days or until these
// units are used, once per owner account (re-creating an organization does not
// grant another trial).
export const BUSINESS_TRIAL_DAYS = 7;
export const BUSINESS_TRIAL_PLAN = {
  code: 'business_trial',
  name: 'Dùng thử doanh nghiệp',
  audience: 'business',
  price: 0,
  currency: 'VND',
  analysisLimit: 5,
  chatLimit: 30,
  draftingLimit: 5,
  memberLimit: FREE_BUSINESS_MEMBER_LIMIT,
  expertSupport: true,
} as const;

/** Grants the one-time trial to an organization; returns false if already used. */
export async function grantBusinessTrial(
  orgId: Types.ObjectId | string,
  ownerId: Types.ObjectId | string,
  session: ClientSession,
  now = new Date(),
) {
  const key = `trial:${ownerId}`;
  if (await SubscriptionPeriodModel.exists({ key }).session(session)) return false;
  await SubscriptionPeriodModel.create(
    [
      {
        orgId,
        key,
        plan: BUSINESS_TRIAL_PLAN,
        startsAt: now,
        endsAt: new Date(now.getTime() + BUSINESS_TRIAL_DAYS * 24 * 60 * 60 * 1000),
      },
    ],
    { session },
  );
  return true;
}

/** The refusal shown when an organization uses AI or buys a plan before its license is approved. */
export const organizationNotVerified = () =>
  AppError.forbidden(
    'Tổ chức chưa được xác thực. Chủ tổ chức cần gửi giấy phép kinh doanh ở trang Quản trị và chờ LawScan duyệt.',
    'ORGANIZATION_NOT_VERIFIED',
  );

/** True for a personal account too: it has no organization to verify. */
export async function isOrganizationVerified(orgId: string, session: ClientSession | null = null) {
  const organization = await OrganizationModel.findById(orgId).select('verification.status').session(session).lean();
  return !organization || organization.verification?.status === 'verified';
}

/** Guards AI work that spends no units. A plan already paid for stays usable without verification. */
export async function assertOrganizationMayUseAi(orgId: string, now = new Date()) {
  if (await isOrganizationVerified(orgId)) return;
  const paid = await SubscriptionPeriodModel.exists({
    orgId,
    cancelledAt: null,
    'plan.price': { $gt: 0 },
    startsAt: { $lte: now },
    endsAt: { $gt: now },
  });
  if (!paid) throw organizationNotVerified();
}

/**
 * Starts the trial on the first approval of the organization. A trial granted at creation,
 * before this rule, is moved to the approval day and keeps the units already used.
 */
export async function startTrialOnApproval(orgId: string, session: ClientSession, now = new Date()) {
  const organization = await OrganizationModel.findById(orgId).session(session);
  if (!organization || organization.trialStartedAt) return;
  const owner = await MembershipModel.findOne({ orgId, role: 'owner' }).session(session);
  if (!owner || (await SubscriptionPeriodModel.exists({ orgId, 'plan.price': { $gt: 0 } }).session(session))) return;
  if (!(await grantBusinessTrial(orgId, owner.userId, session, now))) {
    const moved = await SubscriptionPeriodModel.updateOne(
      { key: `trial:${owner.userId}`, orgId },
      { $set: { startsAt: now, endsAt: new Date(now.getTime() + BUSINESS_TRIAL_DAYS * 24 * 60 * 60 * 1000) } },
      { session },
    );
    // The owner spent the trial on another organization.
    if (!moved.matchedCount) return;
  }
  await OrganizationModel.updateOne({ _id: orgId }, { $set: { trialStartedAt: now } }, { session });
}

const DAY_MS = 24 * 60 * 60 * 1000;
// The next period can be paid during the last 7 days of the current one, or within
// 3 days after it lapsed; only one period is ever paid ahead.
export const RENEWAL_WINDOW_MS = 7 * DAY_MS;
export const RENEWAL_GRACE_MS = 3 * DAY_MS;
// Safety floor for a heavily discounted upgrade; payOS needs a positive amount.
const MIN_UPGRADE_CHARGE = 2000;

// A scheduled downgrade is paid as the renewal, so it lapses with the grace period.
const downgradePaymentDeadline = (effectiveAt: Date) =>
  new Date(effectiveAt.getTime() + RENEWAL_GRACE_MS);

/**
 * Value of the paid time an upgrade replaces: the unused share of the current
 * period plus every period already paid ahead, at what was actually charged.
 */
async function upgradeCredit(orgId: string, audience: string, at: Date, session: ClientSession) {
  const periods = await SubscriptionPeriodModel.find({
    orgId,
    cancelledAt: null,
    'plan.price': { $gt: 0 },
    'plan.audience': audience,
    endsAt: { $gt: at },
  }).session(session);
  let credit = 0;
  for (const period of periods) {
    const length = period.endsAt.getTime() - period.startsAt.getTime();
    const unused = period.endsAt.getTime() - Math.max(period.startsAt.getTime(), at.getTime());
    if (length > 0) credit += (period.paidAmount ?? period.plan.price) * Math.min(1, unused / length);
  }
  return Math.floor(credit);
}

const upgradeAmount = (price: number, credit: number) => Math.max(price - credit, MIN_UPGRADE_CHARGE);
const renewalOpensAt = (endsAt: Date) => new Date(endsAt.getTime() - RENEWAL_WINDOW_MS);

// Settlement re-validates the order against live state. Changing the downgrade
// schedule while a plan order is unpaid would make that payment unfulfillable.
async function assertNoOpenPlanPayment(orgId: string, session: ClientSession) {
  const open = await PaymentModel.exists({
    orgId,
    isOpen: true,
    purpose: { $nin: ['contract_review', 'top_up'] },
  }).session(session);
  if (open)
    throw AppError.conflict(
      'Đang có đơn thanh toán gói chưa hoàn tất. Vui lòng hoàn tất hoặc hủy đơn đó trước khi thay đổi lịch hạ gói.',
      'PLAN_PAYMENT_IN_PROGRESS',
    );
}

export async function seedPlans() {
  for (const plan of DEFAULT_PLANS) {
    await PlanModel.updateOne({ code: plan.code }, { $setOnInsert: plan }, { upsert: true });
    // Add the new benefit without overwriting configured prices, limits or historical usage.
    await PlanModel.updateOne(
      { code: plan.code, draftingLimit: { $exists: false } },
      { $set: { draftingLimit: plan.draftingLimit } },
    );
    await SubscriptionPeriodModel.updateMany(
      { 'plan.code': plan.code, 'plan.draftingLimit': { $exists: false } },
      { $set: { 'plan.draftingLimit': plan.draftingLimit } },
    );
  }
  await migratePersonalDraftingBenefits();
  await migrateExpertSupport();
}

/**
 * Plans and periods stored before expert support became a plan benefit get the default
 * of their plan once. A value already set, for example by a Manager, is kept.
 */
export async function migrateExpertSupport() {
  for (const plan of [...DEFAULT_PLANS, BUSINESS_TRIAL_PLAN]) {
    await PlanModel.updateOne(
      { code: plan.code, expertSupport: { $exists: false } },
      { $set: { expertSupport: plan.expertSupport } },
    );
    await SubscriptionPeriodModel.updateMany(
      { 'plan.code': plan.code, 'plan.expertSupport': { $exists: false } },
      { $set: { 'plan.expertSupport': plan.expertSupport } },
    );
  }
}

/** Whether the plan the account uses now includes expert verification. */
export async function hasExpertSupport(orgId: string, now = new Date()) {
  return mongoose.connection.transaction(async (session) => {
    const { period } = await resolveSubscription(orgId, session, now);
    return period?.plan.expertSupport === true;
  });
}

// Grant the new personal benefit once, without resetting usage, replacing
// positive custom limits, or rewriting expired/cancelled period snapshots.
export async function migratePersonalDraftingBenefits(now = new Date()) {
  let plans = 0;
  let periods = 0;
  for (const plan of DEFAULT_PLANS.filter(item => item.audience === 'personal')) {
    const updatedPlan = await PlanModel.updateOne(
      { code: plan.code, $or: [{ draftingLimit: 0 }, { draftingLimit: { $exists: false } }] },
      { $set: { draftingLimit: plan.draftingLimit } },
    );
    const updatedPeriods = await SubscriptionPeriodModel.updateMany(
      { 'plan.code': plan.code, endsAt: { $gt: now }, cancelledAt: null,
        $or: [{ 'plan.draftingLimit': 0 }, { 'plan.draftingLimit': { $exists: false } }] },
      { $set: { 'plan.draftingLimit': plan.draftingLimit } },
    );
    plans += updatedPlan.modifiedCount;
    periods += updatedPeriods.modifiedCount;
  }
  return { plans, periods };
}

/** The plans on sale, cheapest first. */
export const listPlans = () =>
  PlanModel.find({ isActive: { $ne: false } }).sort({ price: 1 }).select('-__v').lean();

// Shared organization lock: payments, downgrade changes and invitation acceptance serialize here.
export async function lockSubscriptionOrganization(orgId: string, session: ClientSession) {
  return findBillingAccount(orgId, session, true);
}

export async function requireSubscriptionAccess(userId: string, orgId: string, ownerOnly = false) {
  if (userId === orgId) {
    const account = await findBillingAccount(orgId);
    if (account.userId !== userId) throw AppError.forbidden('Bạn không có quyền quản lý gói dịch vụ này.');
    // Staff accounts belong to their organization and have no personal plan.
    if (await MembershipModel.exists({ userId, role: 'staff' }))
      throw AppError.forbidden('Tài khoản thành viên tổ chức không có gói cá nhân.');
    return account;
  }
  const [user, membership] = await Promise.all([
    // Platform roles never act inside an organization, even with a stale membership.
    UserModel.exists({ _id: userId, isActive: true, platformRole: null }),
    findMembership(userId, orgId),
  ]);
  if (!user || !membership)
    throw AppError.forbidden('Bạn không thuộc tổ chức này hoặc tài khoản đã bị vô hiệu hóa.');
  const organization = await OrganizationModel.findById(orgId);
  if (!organization) throw AppError.notFound('Không tìm thấy tổ chức.');
  if (ownerOnly && membership.role !== 'owner') {
    throw AppError.forbidden(
      'Chỉ chủ tổ chức hoặc chủ tài khoản cá nhân được quản lý gói dịch vụ.',
    );
  }
  return organization;
}

export async function resolveSubscription(orgId: string, session: ClientSession, now = new Date()) {
  // Recover reservations left by a terminated process. Heartbeats protect live requests.
  const expiredRuns = await UsageRunModel.find({
    orgId,
    status: 'reserved',
    leaseExpiresAt: { $lte: now },
  }).session(session);
  for (const run of expiredRuns) {
    if (run.chargedToContract) await settleContractCharge(run, false, session);
    else
      await SubscriptionPeriodModel.updateOne(
        { _id: run.periodId },
        { $inc: { [`${run.kind}Reserved`]: -(run.units ?? 1) } },
        { session },
      );
    run.status = 'failed';
    run.error = 'Tác vụ đã hết thời gian xử lý; các lượt đã giữ được hoàn lại.';
    await run.save({ session });
  }
  const organization = await findBillingAccount(orgId, session);
  const subscription = await SubscriptionModel.findOneAndUpdate(
    { orgId },
    { $setOnInsert: { orgId, accountType: organization.isPersonal ? 'personal' : 'organization' } },
    { upsert: true, new: true, session },
  );
  const audience = organization.isPersonal ? 'personal' : 'business';
  let period = await SubscriptionPeriodModel.findOne({
    orgId,
    cancelledAt: null,
    'plan.audience': audience,
    'plan.price': { $gt: 0 },
    startsAt: { $lte: now },
    endsAt: { $gt: now },
  })
    .sort({ startsAt: -1 })
    .session(session);

  // Without a paid plan, a verified organization still within its trial uses the trial period.
  if (!period && !organization.isPersonal && (await isOrganizationVerified(orgId, session)))
    period = await SubscriptionPeriodModel.findOne({
      orgId,
      cancelledAt: null,
      'plan.code': BUSINESS_TRIAL_PLAN.code,
      startsAt: { $lte: now },
      endsAt: { $gt: now },
    }).session(session);

  if (!period && organization.isPersonal) {
    const free = await PlanModel.findOne({ code: 'personal_free' }).session(session).lean();
    if (!free)
      throw AppError.internal(
        'Các gói dịch vụ chưa được khởi tạo. Vui lòng liên hệ quản trị viên.',
      );
    const dates = vietnamCalendarMonth(now);
    const personalUser = await UserModel.findOne(
      { _id: organization.userId },
    )
      .select('_id')
      .session(session);
    if (!personalUser)
      throw AppError.conflict('Không tìm thấy tài khoản của không gian cá nhân này.');
    // Free credits belong to the account: recreating a workspace must not reset them.
    const key = `free:${personalUser.id}:${dates.startsAt.toISOString()}`;
    period = await SubscriptionPeriodModel.findOneAndUpdate(
      { key },
      {
        $set: { orgId },
        $setOnInsert: { key, plan: free, ...dates },
      },
      { upsert: true, new: true, session },
    );
  }

  const scheduled = subscription.scheduledDowngrade;
  // Paid downgrade activates only after its next period has actually been paid.
  // Once its payment window has closed the schedule can no longer be fulfilled,
  // so drop it instead of leaving the account blocked by a stale seat limit.
  if (
    scheduled &&
    ((scheduled.effectiveAt <= now && period?.plan.code === scheduled.planCode) ||
      now >= downgradePaymentDeadline(scheduled.effectiveAt))
  ) {
    subscription.scheduledDowngrade = undefined;
    await subscription.save({ session });
  }
  // An unpaid organization can collaborate with two invitees plus its owner.
  // Personal workspaces remain single-user until converted to an organization.
  let memberLimit =
    period?.plan.memberLimit ?? (organization.isPersonal ? 1 : FREE_BUSINESS_MEMBER_LIMIT);
  if (subscription.scheduledDowngrade) {
    const target = await PlanModel.findOne({
      code: subscription.scheduledDowngrade.planCode,
    }).session(session);
    if (target) memberLimit = Math.min(memberLimit, target.memberLimit);
  }
  return { organization, subscription, period, memberLimit };
}

/**
 * Where the account stands in the renewal cycle: the next period can be paid in the
 * last 7 days of the current one or within 3 days after it lapsed, once.
 */
async function renewalState(
  orgId: string,
  scheduled: { planCode: PlanCode; effectiveAt: Date } | null | undefined,
  session: ClientSession,
  now = new Date(),
) {
  const latest = await SubscriptionPeriodModel.findOne({
    orgId,
    cancelledAt: null,
    'plan.price': { $gt: 0 },
    endsAt: { $gt: new Date(now.getTime() - RENEWAL_GRACE_MS) },
  })
    .sort({ endsAt: -1 })
    .session(session);
  if (!latest)
    return { status: 'none' as const, planCode: null, payable: false, offSale: false, dueAt: null, opensAt: null, graceUntil: null };
  const planCode = scheduled?.planCode ?? latest.plan.code;
  const next = await PlanModel.findOne({ code: planCode }).select('price isActive').session(session).lean();
  const offSale = next?.isActive === false && scheduled?.planCode !== planCode;
  const status =
    latest.startsAt > now
      ? ('renewed' as const)
      : now.getTime() < latest.endsAt.getTime() - RENEWAL_WINDOW_MS
        ? ('not_open' as const)
        : now < latest.endsAt
          ? ('open' as const)
          : ('grace' as const);
  return {
    status,
    planCode,
    // A downgrade to a free plan simply lapses; there is nothing to pay.
    // A plan taken off sale cannot be renewed, unless the renewal was already scheduled.
    payable: (next?.price ?? 0) > 0 && !offSale,
    offSale,
    dueAt: latest.endsAt,
    opensAt: renewalOpensAt(latest.endsAt),
    graceUntil: new Date(latest.endsAt.getTime() + RENEWAL_GRACE_MS),
  };
}

export async function getSubscription(userId: string, orgId: string) {
  await requireSubscriptionAccess(userId, orgId);
  return mongoose.connection.transaction(async (session) => {
    await lockSubscriptionOrganization(orgId, session);
    const state = await resolveSubscription(orgId, session);
    const memberCount = state.organization.userId
      ? 1
      : await countMembers(orgId, session);
    const pendingInvitations = await OrganizationInvitationModel.countDocuments({
      orgId,
      status: 'pending',
      expiresAt: { $gt: new Date() },
    }).session(session);
    const futurePeriods = await SubscriptionPeriodModel.find({
      orgId,
      cancelledAt: null,
      'plan.audience': state.organization.isPersonal ? 'personal' : 'business',
      startsAt: { $gt: new Date() },
    })
      .sort({ startsAt: 1 })
      .select('plan startsAt endsAt')
      .session(session);
    const previouslyPaid = await SubscriptionPeriodModel.exists({
      orgId,
      'plan.price': { $gt: 0 },
    }).session(session);
    const period = state.period;
    const verificationRequired = !period && !(await isOrganizationVerified(orgId, session));
    const renewal = await renewalState(orgId, state.subscription.scheduledDowngrade, session);
    return {
      orgId,
      renewal,
      // AI stays closed until a Manager approves the business license.
      verificationRequired,
      trial:
        period?.plan.code === BUSINESS_TRIAL_PLAN.code
          ? {
              endsAt: period.endsAt,
              // Last 3 days: the app reminds the owner to choose a plan.
              endingSoon: period.endsAt.getTime() - Date.now() <= 3 * 24 * 60 * 60 * 1000,
            }
          : null,
      status: period ? 'active' : previouslyPaid ? 'expired' : 'unsubscribed',
      plan: period?.plan ?? null,
      periodId: period?.id ?? null,
      startsAt: period?.startsAt ?? null,
      endsAt: period?.endsAt ?? null,
      scheduledDowngrade: state.subscription.scheduledDowngrade ?? null,
      futurePeriods,
      members: {
        count: memberCount,
        pending: pendingInvitations,
        limit: state.memberLimit,
        // Pending invitations do not hold a seat: the seat is checked when one is accepted.
        available: Math.max(0, state.memberLimit - memberCount),
      },
      analysis: readUsageCounter(period, 'analysis'),
      chat: readUsageCounter(period, 'chat'),
      drafting: readUsageCounter(period, 'drafting'),
      reviewPagesPerUnit: REVIEW_PAGES_PER_UNIT,
      ...(state.organization.isPersonal ? {
        contractReviewPricing: { unitPrice: env.PERSONAL_REVIEW_PRICE_PER_UNIT, pagesPerUnit: REVIEW_PAGES_PER_UNIT },
      } : {}),
    };
  });
}

// Caller must hold the organization lock inside the same transaction as joining.
export async function assertMemberCapacity(orgId: string, session: ClientSession) {
  const state = await resolveSubscription(orgId, session);
  const count = await countMembers(orgId, session);
  if (count >= state.memberLimit)
    throw AppError.forbidden(
      'Đã đạt giới hạn thành viên. Vui lòng nâng cấp gói hoặc xóa bớt thành viên.',
      'MEMBER_LIMIT_REACHED',
    );
}


const planOffSale = () =>
  AppError.conflict('Gói này đã ngừng bán. Vui lòng chọn gói khác.', 'PLAN_NOT_AVAILABLE');

export async function scheduleDowngrade(userId: string, orgId: string, planCode: PlanCode) {
  await requireSubscriptionAccess(userId, orgId, true);
  return mongoose.connection.transaction(async (session) => {
    await lockSubscriptionOrganization(orgId, session);
    await assertNoOpenPlanPayment(orgId, session);
    const { subscription, period } = await resolveSubscription(orgId, session);
    if (
      subscription.scheduledDowngrade &&
      (await SubscriptionPeriodModel.exists({
        orgId,
        cancelledAt: null,
        startsAt: { $gte: subscription.scheduledDowngrade.effectiveAt },
        'plan.code': subscription.scheduledDowngrade.planCode,
        'plan.price': { $gt: 0 },
      }).session(session))
    ) {
      throw AppError.conflict('Lịch hạ gói đã được thanh toán nên không thể thay thế.');
    }
    const target = await PlanModel.findOne({ code: planCode }).session(session);
    if (!target) throw AppError.notFound('Không tìm thấy gói dịch vụ.');
    if (target.isActive === false) throw planOffSale();
    if (
      !period ||
      !target ||
      target.audience !== period.plan.audience ||
      target.price >= period.plan.price
    ) {
      throw AppError.badRequest(
        'Vui lòng chọn gói thấp hơn, cùng loại cá nhân hoặc doanh nghiệp, khi gói trả phí hiện tại còn hiệu lực.',
      );
    }
    const count = await countMembers(orgId, session);
    if (count > target.memberLimit)
      throw AppError.conflict(
        'Vui lòng giảm số thành viên cho phù hợp với gói mới trước khi lên lịch hạ gói.',
      );
    const lastPaidPeriod = await SubscriptionPeriodModel.findOne({
      orgId,
      cancelledAt: null,
      'plan.price': { $gt: 0 },
      endsAt: { $gt: new Date() },
    })
      .sort({ endsAt: -1 })
      .session(session);
    subscription.scheduledDowngrade = { planCode, effectiveAt: lastPaidPeriod!.endsAt };
    await subscription.save({ session });
    return subscription.scheduledDowngrade;
  });
}

export async function cancelDowngrade(userId: string, orgId: string) {
  await requireSubscriptionAccess(userId, orgId, true);
  return mongoose.connection.transaction(async (session) => {
    await lockSubscriptionOrganization(orgId, session);
    const { subscription: sub } = await resolveSubscription(orgId, session);
    if (!sub.scheduledDowngrade) throw AppError.notFound('Chưa có lịch hạ gói.');
    await assertNoOpenPlanPayment(orgId, session);
    const paid = await SubscriptionPeriodModel.exists({
      orgId,
      cancelledAt: null,
      startsAt: { $gte: sub.scheduledDowngrade.effectiveAt },
      'plan.code': sub.scheduledDowngrade.planCode,
      'plan.price': { $gt: 0 },
    }).session(session);
    if (paid) throw AppError.conflict('Kỳ hạ gói đã được thanh toán nên không thể hủy tại đây.');
    sub.scheduledDowngrade = undefined;
    await sub.save({ session });
  });
}

export interface PaidSubscriptionInput {
  orgId: string;
  planCode: PlanCode;
  amount: number;
  paymentReference: string;
  action: 'purchase' | 'renew' | 'upgrade' | 'downgrade';
  // When the checkout was created. A payment that settles after the period it
  // renews or upgrades has ended must still be honoured, not left unfulfillable.
  orderedAt?: Date;
}

// The same validation runs before checkout and again after verified settlement.
export async function validatePaidSubscriptionPurchase(input: PaidSubscriptionInput, now = new Date()) {
  await applyPaidSubscription(input, now, true);
}

export interface PlanCheckoutQuote {
  planCode: PlanCode;
  action: PaidSubscriptionInput['action'];
  // A lower plan is chosen by scheduling it; it is then paid as the renewal.
  needsSchedule: boolean;
  listPrice: number;
  credit: number;
  amount: number | null;
  quotedAt: Date;
  blockReason: string | null;
  blockCode: string | null;
  blockStatus: number | null;
}

/**
 * Decides on the server what buying `planCode` means right now (purchase, renewal,
 * upgrade, or scheduling a downgrade) and what it costs, so the client never picks
 * the payment action itself.
 */
export async function quotePlanCheckout(
  userId: string,
  orgId: string,
  planCode: PlanCode,
  now = new Date(),
): Promise<PlanCheckoutQuote> {
  await requireSubscriptionAccess(userId, orgId, true);
  const plan = await PlanModel.findOne({ code: planCode }).lean();
  if (!plan) throw AppError.notFound('Không tìm thấy gói dịch vụ.');
  const { scheduledRenewal, ...quote } = await mongoose.connection.transaction(async (session) => {
    await lockSubscriptionOrganization(orgId, session);
    const { period, subscription } = await resolveSubscription(orgId, session, now);
    const scheduled = subscription.scheduledDowngrade;
    const paid = period && period.plan.price > 0 ? period : null;
    let action: PlanCheckoutQuote['action'];
    const scheduledRenewal = scheduled?.planCode === plan.code;
    if (scheduledRenewal) action = 'renew';
    else if (!paid) {
      // Within the grace period the lapsed plan is still renewed, not bought anew.
      const lapsed = await SubscriptionPeriodModel.findOne({
        orgId,
        cancelledAt: null,
        'plan.price': { $gt: 0 },
        endsAt: { $gt: new Date(now.getTime() - RENEWAL_GRACE_MS), $lte: now },
      })
        .sort({ endsAt: -1 })
        .session(session);
      action = lapsed?.plan.code === plan.code ? 'renew' : 'purchase';
    } else if (plan.price > paid.plan.price) action = 'upgrade';
    else if (plan.code === paid.plan.code) action = 'renew';
    else action = 'downgrade';
    const credit =
      action === 'upgrade' ? await upgradeCredit(orgId, plan.audience, now, session) : 0;
    return {
      planCode,
      action,
      needsSchedule: action === 'downgrade',
      listPrice: plan.price,
      credit,
      amount: action === 'downgrade' ? null : action === 'upgrade' ? upgradeAmount(plan.price, credit) : plan.price,
      quotedAt: now,
      scheduledRenewal,
      blockReason: null as string | null,
      blockCode: null as string | null,
      blockStatus: null as number | null,
    };
  });
  // A plan taken off sale can only still be paid for as a downgrade already scheduled.
  if (plan.isActive === false && !scheduledRenewal) {
    const offSale = planOffSale();
    quote.blockReason = offSale.message;
    quote.blockCode = offSale.code ?? null;
    quote.blockStatus = offSale.statusCode;
  } else if (quote.action === 'purchase' && plan.audience === 'business' && !(await isOrganizationVerified(orgId))) {
    // Renewals and upgrades of a plan already paid for stay open.
    const refusal = organizationNotVerified();
    quote.blockReason = refusal.message;
    quote.blockCode = refusal.code ?? null;
    quote.blockStatus = refusal.statusCode;
  } else if (quote.amount !== null) {
    try {
      await validatePaidSubscriptionPurchase(
        { orgId, planCode, action: quote.action, amount: quote.amount, paymentReference: 'quote', orderedAt: now },
        now,
      );
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      quote.blockReason = error.message;
      quote.blockCode = error.code ?? null;
      quote.blockStatus = error.statusCode;
    }
  }
  return quote;
}

/** INTERNAL ONLY: a verified payment adapter must call this; never expose as an owner activation API. */
export async function activatePaidSubscription(input: PaidSubscriptionInput, now = new Date()) {
  return (await applyPaidSubscription(input, now, false))!;
}

async function applyPaidSubscription(
  input: PaidSubscriptionInput,
  now = new Date(),
  validateOnly = false,
) {
  if (!input.paymentReference.trim()) throw AppError.badRequest('Thiếu mã tham chiếu thanh toán.');
  return mongoose.connection.transaction(async (session) => {
    const organization = await lockSubscriptionOrganization(input.orgId, session);
    const existing = await SubscriptionPeriodModel.findOne({
      paymentReference: input.paymentReference,
    }).session(session);
    if (existing) {
      if (
        existing.orgId.toString() !== input.orgId ||
        existing.plan.code !== input.planCode ||
        (existing.paidAmount ?? existing.plan.price) !== input.amount ||
        existing.paymentAction !== input.action
      ) {
        throw AppError.conflict('Mã tham chiếu thanh toán đã được dùng cho giao dịch khác.');
      }
      return existing;
    }
    const plan = await PlanModel.findOne({ code: input.planCode }).session(session).lean();
    if (
      !plan ||
      plan.price <= 0 ||
      plan.audience !== (organization.isPersonal ? 'personal' : 'business')
    ) {
      throw AppError.badRequest(
        'Số tiền thanh toán hoặc gói dịch vụ không phù hợp với tài khoản này.',
      );
    }
    // Validate against the state the owner saw at checkout, but never in the future.
    const orderedAt = input.orderedAt && input.orderedAt < now ? input.orderedAt : now;
    // Read before resolving: a downgrade ordered inside its payment window stays
    // payable even if the window closes before settlement clears the schedule.
    const scheduledAtOrder = (
      await SubscriptionModel.findOne({ orgId: input.orgId }).session(session).lean()
    )?.scheduledDowngrade;
    const { period: current, subscription } = await resolveSubscription(
      input.orgId,
      session,
      now,
    );
    const paidPeriods = {
      orgId: input.orgId,
      cancelledAt: null,
      'plan.price': { $gt: 0 },
    };
    const last = await SubscriptionPeriodModel.findOne({ ...paidPeriods, endsAt: { $gt: now } })
      .sort({ endsAt: -1 })
      .session(session);
    let startsAt = now;
    let expectedAmount = plan.price;
    if (input.action === 'purchase') {
      if (last)
        throw AppError.conflict('Đã có gói đang hoạt động hoặc kỳ gói đã thanh toán trước.');
      if (subscription.scheduledDowngrade)
        throw AppError.conflict('Vui lòng hoàn tất hoặc hủy lịch hạ gói trước.');
    } else if (input.action === 'renew' || input.action === 'downgrade') {
      // Renewal pays the next period of the plan chosen for it: the current plan, or
      // the one a scheduled downgrade selected. `downgrade` is kept as an alias.
      const renewable = await SubscriptionPeriodModel.findOne({
        ...paidPeriods,
        endsAt: { $gt: new Date(orderedAt.getTime() - RENEWAL_GRACE_MS) },
      })
        .sort({ endsAt: -1 })
        .session(session);
      const scheduled = subscription.scheduledDowngrade ?? scheduledAtOrder;
      const nextPlan = scheduled?.planCode ?? renewable?.plan.code;
      if (!renewable || plan.code !== nextPlan)
        throw AppError.conflict(
          scheduled
            ? 'Kỳ tới đã chọn gói khác. Hãy gia hạn theo gói đã chọn hoặc hủy lịch hạ gói.'
            : 'Chỉ có thể gia hạn gói đang dùng hoặc vừa hết hạn trong 3 ngày.',
          'RENEWAL_PLAN_MISMATCH',
        );
      if (renewable.startsAt > orderedAt)
        throw AppError.conflict('Kỳ tiếp theo đã được thanh toán.', 'ALREADY_RENEWED');
      if (renewable.endsAt.getTime() - orderedAt.getTime() > RENEWAL_WINDOW_MS)
        throw AppError.conflict(
          `Có thể gia hạn từ ${renewalOpensAt(renewable.endsAt).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}.`,
          'RENEWAL_NOT_OPEN',
        );
      startsAt = renewable.endsAt > now ? renewable.endsAt : now;
    } else {
      const activeAtOrder = await SubscriptionPeriodModel.findOne({
        ...paidPeriods,
        startsAt: { $lte: orderedAt },
        endsAt: { $gt: orderedAt },
      })
        .sort({ startsAt: -1 })
        .session(session);
      const base = current && current.plan.price > 0 ? current : (activeAtOrder ?? current);
      if (!base || plan.price <= base.plan.price)
        throw AppError.conflict('Gói được chọn không phải là gói nâng cấp.');
      expectedAmount = upgradeAmount(
        plan.price,
        await upgradeCredit(input.orgId, plan.audience, orderedAt, session),
      );
    }
    if (input.amount !== expectedAmount)
      throw AppError.badRequest(
        'Số tiền thanh toán hoặc gói dịch vụ không phù hợp với tài khoản này.',
        'PLAN_AMOUNT_MISMATCH',
      );
    const members = await countMembers(input.orgId, session);
    if (members > plan.memberLimit)
      throw AppError.conflict('Số thành viên hiện tại vượt giới hạn của gói được chọn.');
    if (validateOnly) return null;
    // Purchased top-ups survive an upgrade: unused units move to the new period.
    const carriedBonus =
      input.action === 'upgrade' && current && current.plan.price > 0
        ? {
            analysisBonus: unusedBonus(current, 'analysis'),
            chatBonus: unusedBonus(current, 'chat'),
            draftingBonus: unusedBonus(current, 'drafting'),
          }
        : {};
    if (input.action === 'upgrade') {
      await SubscriptionPeriodModel.updateMany(
        { orgId: input.orgId, cancelledAt: null, endsAt: { $gt: now } },
        { $set: { cancelledAt: now } },
        { session },
      );
      subscription.scheduledDowngrade = undefined;
      await subscription.save({ session });
    }
    const [period] = await SubscriptionPeriodModel.create(
      [
        {
          orgId: input.orgId,
          key: `payment:${input.paymentReference}`,
          paymentReference: input.paymentReference,
          paymentAction: input.action,
          paidAmount: input.amount,
          plan,
          startsAt,
          endsAt: addSubscriptionMonth(startsAt),
          ...carriedBonus,
        },
      ],
      { session },
    );
    return period;
  });
}
