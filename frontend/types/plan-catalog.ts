import type { SubscriptionPlan, TopUpPack } from "./subscription";

// `openOrders`: unfinished payments that lock the item until they are paid or expire.
export type CatalogPlan = SubscriptionPlan & { updatedAt: string; openOrders: number };
export type CatalogTopUpPack = TopUpPack & { updatedAt: string; openOrders: number };
export type PlanCatalog = { plans: CatalogPlan[]; topUpPacks: CatalogTopUpPack[] };

export type PlanChanges = Partial<Pick<SubscriptionPlan, "name" | "price" | "analysisLimit" | "draftingLimit" | "chatLimit" | "memberLimit" | "expertSupport">>;
export type TopUpPackChanges = Partial<Pick<TopUpPack, "name" | "units" | "price">>;
