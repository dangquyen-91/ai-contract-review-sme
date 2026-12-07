"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { planCatalogApi } from "@/lib/api/plan-catalog";
import { planKeys } from "@/lib/query-keys/plans";
import type { CatalogPlan, CatalogTopUpPack, CatalogTrial, NewPlan, PlanChanges, TopUpPackChanges, TrialChanges } from "@/types/plan-catalog";

export function usePlanCatalog() {
  return useQuery({
    queryKey: planKeys.catalog,
    queryFn: ({ signal }) => planCatalogApi.get(signal),
    retry: false,
  });
}

export function usePlanCatalogActions() {
  const client = useQueryClient();
  // The public price lists change too.
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: planKeys.catalog }),
      client.invalidateQueries({ queryKey: planKeys.all }),
      client.invalidateQueries({ queryKey: planKeys.topUpPacks }),
    ]);
  const updatePlan = useMutation({
    mutationFn: ({ plan, changes }: { plan: CatalogPlan; changes: PlanChanges }) => planCatalogApi.updatePlan(plan, changes),
    onSettled: refresh,
  });
  const createPlan = useMutation({
    mutationFn: (plan: NewPlan) => planCatalogApi.createPlan(plan),
    onSettled: refresh,
  });
  const setPlanStatus = useMutation({
    mutationFn: ({ plan, isActive }: { plan: CatalogPlan; isActive: boolean }) => planCatalogApi.setPlanStatus(plan, isActive),
    onSettled: refresh,
  });
  const updateTopUpPack = useMutation({
    mutationFn: ({ pack, changes }: { pack: CatalogTopUpPack; changes: TopUpPackChanges }) => planCatalogApi.updateTopUpPack(pack, changes),
    onSettled: refresh,
  });
  const updateTrial = useMutation({
    mutationFn: ({ trial, changes }: { trial: CatalogTrial; changes: TrialChanges }) => planCatalogApi.updateTrial(trial, changes),
    onSettled: () => client.invalidateQueries({ queryKey: planKeys.catalog }),
  });
  return { updatePlan, createPlan, setPlanStatus, updateTopUpPack, updateTrial };
}
