"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { expertFeedbackApi } from "@/lib/api/expert-feedback";
import { expertFeedbackKeys } from "@/lib/query-keys/expert-feedback";
import type { FeedbackPeriod, ManagedFeedbackFilters, SaveExpertFeedback } from "@/types/expert-feedback";

/** The requester's own rating of one finished verification attempt. */
export function useRequestFeedback(reviewId: string, attempt: number) {
  const client = useQueryClient();
  const queryKey = expertFeedbackKeys.request(reviewId, attempt);
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => expertFeedbackApi.get(reviewId, attempt, signal),
    retry: false,
  });
  const save = useMutation({
    mutationFn: (input: Omit<SaveExpertFeedback, "attempt">) => expertFeedbackApi.save(reviewId, { attempt, ...input }),
    retry: false,
    onSuccess: (state) => client.setQueryData(queryKey, state),
    // Another tab may have rated already, or the edit window may have closed.
    onError: () => client.invalidateQueries({ queryKey }),
  });
  return { query, save };
}

export function useOwnFeedback(period: FeedbackPeriod, page: number, limit: number) {
  return useQuery({
    queryKey: expertFeedbackKeys.mine(period, page),
    queryFn: ({ signal }) => expertFeedbackApi.mine(period, page, limit, signal),
    placeholderData: keepPreviousData,
  });
}

export function useExpertRatings(period: FeedbackPeriod) {
  return useQuery({
    queryKey: expertFeedbackKeys.experts(period),
    queryFn: ({ signal }) => expertFeedbackApi.experts(period, signal),
    placeholderData: keepPreviousData,
  });
}

export function useManagedFeedback(page: number, limit: number, filters: ManagedFeedbackFilters) {
  return useQuery({
    queryKey: expertFeedbackKeys.managed(page, limit, filters),
    queryFn: ({ signal }) => expertFeedbackApi.managed(page, limit, filters, signal),
    placeholderData: keepPreviousData,
  });
}
