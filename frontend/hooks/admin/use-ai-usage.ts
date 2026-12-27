"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adminOperationsApi } from "@/lib/api/admin-operations";
import { adminOperationKeys } from "@/lib/query-keys/admin-operations";

/** Tokens, estimated cost, budget and key state; refreshed while the page is open. */
export function useAiUsage() {
  return useQuery({
    queryKey: adminOperationKeys.aiUsage,
    queryFn: ({ signal }) => adminOperationsApi.aiUsage(signal),
    refetchInterval: 60_000,
  });
}

export function useSetAiBudget() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (monthlyBudgetVnd: number | null) => adminOperationsApi.setAiBudget(monthlyBudgetVnd),
    onSuccess: (report) => queryClient.setQueryData(adminOperationKeys.aiUsage, report),
  });
}

export function useCheckAiKey() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => adminOperationsApi.checkAiKey(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: adminOperationKeys.aiUsage }),
  });
}
