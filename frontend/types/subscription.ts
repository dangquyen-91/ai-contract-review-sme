// Managers can add plans, so a plan code is any code matching this pattern.
export const PLAN_CODE_PATTERN = /^[a-z][a-z0-9_]{2,39}$/;
export type PlanCode = string;
export type PlanAudience = "personal" | "business";

export type SubscriptionPlan = {
  code: PlanCode;
  name: string;
  audience: PlanAudience;
  price: number;
  currency: "VND";
  analysisLimit: number;
  draftingLimit: number;
  chatLimit: number;
  memberLimit: number;
  // A legal expert can verify the AI review results.
  expertSupport?: boolean;
};

// `limit` includes purchased top-up units (`bonus`) on top of the plan's own `planLimit`.
export type UsageCounter = {
  used: number;
  reserved: number;
  limit: number;
  available: number;
  planLimit?: number;
  bonus?: number;
};

export type UsageKind = "analysis" | "chat" | "drafting";
export type TopUpPack = {
  code: string;
  name: string;
  audience: PlanAudience;
  kind: UsageKind;
  units: number;
  price: number;
  currency: "VND";
};

export type RenewalState = {
  // not_open: before the last 7 days; open: last 7 days; grace: up to 3 days after it ended.
  status: "none" | "not_open" | "open" | "grace" | "renewed";
  planCode: PlanCode | null;
  payable: boolean;
  // The plan to renew was taken off sale, so the account has to choose another plan.
  offSale?: boolean;
  dueAt: string | null;
  opensAt: string | null;
  graceUntil: string | null;
};

// Decided by the server: what buying a plan means right now and what it costs.
export type PlanQuote = {
  planCode: PlanCode;
  action: "purchase" | "renew" | "upgrade" | "downgrade";
  needsSchedule: boolean;
  listPrice: number;
  credit: number;
  amount: number | null;
  quotedAt: string;
  blockReason: string | null;
  blockCode: string | null;
};

export type OrganizationSubscription = {
  status: string;
  renewal?: RenewalState;
  // The organization needs an approved business license before it can use AI.
  verificationRequired?: boolean;
  // One-time 7-day trial of a verified organization, while it is active.
  trial?: { endsAt: string; endingSoon: boolean } | null;
  plan: SubscriptionPlan | null;
  startsAt: string | null;
  endsAt: string | null;
  scheduledDowngrade: { planCode: PlanCode; effectiveAt: string } | null;
  // Paid periods that start after the current one (renewals, a paid downgrade).
  futurePeriods?: { plan: SubscriptionPlan; startsAt: string; endsAt: string }[];
  members: { count: number; pending: number; limit: number; available: number };
  analysis: UsageCounter;
  chat: UsageCounter;
  drafting: UsageCounter;
  reviewPagesPerUnit: number;
  contractReviewPricing?: { unitPrice: number; pagesPerUnit: number };
};
