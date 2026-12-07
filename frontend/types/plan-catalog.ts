import type { SubscriptionPlan, TopUpPack } from "./subscription";

// `openOrders`: unfinished payments that lock the item until they are paid or expire.
// `isActive`: false when the plan is off sale (hidden from the price list).
export type CatalogPlan = SubscriptionPlan & { updatedAt: string; openOrders: number; isActive?: boolean };
export type CatalogTopUpPack = TopUpPack & { updatedAt: string; openOrders: number };
// The one-time business trial: never sold, only its length, units and seats are managed.
export type CatalogTrial = Pick<SubscriptionPlan, "code" | "name" | "price" | "analysisLimit" | "draftingLimit" | "chatLimit" | "memberLimit"> & {
  durationDays: number;
  expertSupport?: boolean;
  updatedAt: string;
};
export type PlanCatalog = { plans: CatalogPlan[]; topUpPacks: CatalogTopUpPack[]; trial?: CatalogTrial | null };

export type PlanChanges = Partial<Pick<SubscriptionPlan, "name" | "price" | "analysisLimit" | "draftingLimit" | "chatLimit" | "memberLimit" | "expertSupport">>;
export type NewPlan = Pick<SubscriptionPlan, "code" | "name" | "audience" | "price" | "analysisLimit" | "draftingLimit" | "chatLimit" | "memberLimit"> & { expertSupport: boolean };
export type TopUpPackChanges = Partial<Pick<TopUpPack, "name" | "units" | "price">>;
export type TrialChanges = Partial<Pick<CatalogTrial, "durationDays" | "analysisLimit" | "draftingLimit" | "chatLimit" | "memberLimit">>;
