import { apiRequest } from "./client";
import type { CatalogPlan, CatalogTopUpPack, CatalogTrial, NewPlan, PlanCatalog, PlanChanges, TopUpPackChanges, TrialChanges } from "@/types/plan-catalog";

/** Prices and limits of the plans and top-up packs, for Managers. */
export const planCatalogApi = {
  get: (signal?: AbortSignal) => apiRequest<PlanCatalog>({ url: "/manager/plan-catalog", signal }),
  updatePlan: (plan: CatalogPlan, changes: PlanChanges) =>
    apiRequest<CatalogPlan>({ url: `/manager/plan-catalog/plans/${plan.code}`, method: "PATCH", data: { updatedAt: plan.updatedAt, ...changes } }),
  createPlan: (plan: NewPlan) => apiRequest<CatalogPlan>({ url: "/manager/plan-catalog/plans", method: "POST", data: plan }),
  setPlanStatus: (plan: CatalogPlan, isActive: boolean) =>
    apiRequest<CatalogPlan>({ url: `/manager/plan-catalog/plans/${plan.code}/status`, method: "PATCH", data: { updatedAt: plan.updatedAt, isActive } }),
  updateTrial: (trial: CatalogTrial, changes: TrialChanges) =>
    apiRequest<CatalogTrial>({ url: "/manager/plan-catalog/trial", method: "PATCH", data: { updatedAt: trial.updatedAt, ...changes } }),
  updateTopUpPack: (pack: CatalogTopUpPack, changes: TopUpPackChanges) =>
    apiRequest<CatalogTopUpPack>({ url: `/manager/plan-catalog/top-up-packs/${pack.code}`, method: "PATCH", data: { updatedAt: pack.updatedAt, ...changes } }),
};
