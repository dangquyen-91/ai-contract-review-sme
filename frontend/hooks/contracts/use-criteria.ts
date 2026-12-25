"use client";

import { useQuery } from "@tanstack/react-query";
import { criteriaApi } from "@/lib/api/criteria";
import { criteriaKeys } from "@/lib/query-keys/contracts";

export function useReviewCriteria(reviewId?: string | null) {
  return useQuery({
    queryKey: criteriaKeys.review(reviewId ?? ""),
    queryFn: ({ signal }) => criteriaApi.review(reviewId as string, signal),
    enabled: Boolean(reviewId),
    staleTime: 60_000,
  });
}

export function useReviewScope(contractId: string, enabled = true) {
  return useQuery({
    queryKey: criteriaKeys.scope(contractId),
    queryFn: ({ signal }) => criteriaApi.scope(contractId, signal),
    enabled: Boolean(contractId) && enabled,
  });
}

export function useVersionComparison(contractId: string, from?: string, to?: string) {
  return useQuery({
    queryKey: criteriaKeys.compare(contractId, from ?? "", to ?? ""),
    queryFn: ({ signal }) => criteriaApi.compare(contractId, from as string, to as string, signal),
    enabled: Boolean(contractId && from && to),
    retry: false,
    staleTime: 60_000,
  });
}

export function useContractTypeCriteria(code?: string, filters: { party?: string; industry?: string } = {}, enabled = true) {
  return useQuery({
    queryKey: criteriaKeys.contractType(code ?? "", filters.party, filters.industry),
    queryFn: ({ signal }) => criteriaApi.contractType(code as string, filters, signal),
    enabled: Boolean(code) && enabled,
    staleTime: 5 * 60_000,
  });
}
