import { apiRequest } from "./client";
import type { CatalogPlan, CatalogTopUpPack, PlanCatalog, PlanChanges, TopUpPackChanges } from "@/types/plan-catalog";

/** Prices and limits of the plans and top-up packs, for Managers. */
export const planCatalogApi = {
  get: (signal?: AbortSignal) => apiRequest<PlanCatalog>({ url: "/manager/plan-catalog", signal }),
  updatePlan: (plan: CatalogPlan, changes: PlanChanges) =>
    apiRequest<CatalogPlan>({ url: `/manager/plan-catalog/plans/${plan.code}`, method: "PATCH", data: { updatedAt: plan.updatedAt, ...changes } }),
  updateTopUpPack: (pack: CatalogTopUpPack, changes: TopUpPackChanges) =>
    apiRequest<CatalogTopUpPack>({ url: `/manager/plan-catalog/top-up-packs/${pack.code}`, method: "PATCH", data: { updatedAt: pack.updatedAt, ...changes } }),
};
