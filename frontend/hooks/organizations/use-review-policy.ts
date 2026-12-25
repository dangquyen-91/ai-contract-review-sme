"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiClientError } from "@/lib/api/client";
import { reviewPolicyApi } from "@/lib/api/review-policy";
import { reviewPolicyKeys } from "@/lib/query-keys/organizations";
import type { PolicyRuleInput, ReviewPolicy } from "@/types/review-policy";

export function useReviewPolicy(orgId: string) {
  return useQuery({
    queryKey: reviewPolicyKeys.policy(orgId),
    queryFn: ({ signal }) => reviewPolicyApi.get(orgId, signal),
    enabled: Boolean(orgId),
  });
}

export function useReviewPolicyOptions(orgId: string) {
  return useQuery({
    queryKey: reviewPolicyKeys.options(orgId),
    queryFn: ({ signal }) => reviewPolicyApi.options(orgId, signal),
    enabled: Boolean(orgId),
    staleTime: 5 * 60_000,
  });
}

export function useReviewPolicyHistory(orgId: string, page: number, enabled: boolean) {
  return useQuery({
    queryKey: reviewPolicyKeys.history(orgId, page),
    queryFn: ({ signal }) => reviewPolicyApi.history(orgId, page, 10, signal),
    enabled: Boolean(orgId) && enabled,
    retry: false,
    placeholderData: keepPreviousData,
  });
}

export function useSaveReviewPolicy(orgId: string) {
  const client = useQueryClient();
  return useMutation<ReviewPolicy, ApiClientError, { revision: number; rules: PolicyRuleInput[] }>({
    mutationFn: (input) => reviewPolicyApi.save(orgId, input),
    onSuccess: (policy) => {
      client.setQueryData(reviewPolicyKeys.policy(orgId), policy);
      void client.invalidateQueries({ queryKey: reviewPolicyKeys.histories(orgId) });
      void client.invalidateQueries({ queryKey: ["criteria"] });
    },
    onError: (error) => {
      if (error.serverCode === "REVIEW_POLICY_CHANGED") void client.invalidateQueries({ queryKey: reviewPolicyKeys.policy(orgId) });
    },
  });
}
