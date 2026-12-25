"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { expertConsultationApi } from "@/lib/api/expert-consultation";
import { expertConsultationKeys } from "@/lib/query-keys/expert-consultation";

/** The signed-in expert's own schedule. */
export function useOwnSchedule() {
  const client = useQueryClient();
  const queryKey = expertConsultationKeys.schedule();
  const query = useQuery({ queryKey, queryFn: ({ signal }) => expertConsultationApi.schedule(signal) });
  const save = useMutation({
    mutationFn: expertConsultationApi.saveSchedule,
    retry: false,
    onSuccess: (schedule) => client.setQueryData(queryKey, schedule),
  });
  return { query, save };
}

/** Requester: times the expert is free. Reloaded with the meeting, and while choosing. */
export function useFreeSlots(reviewId: string, attempt: number, enabled: boolean) {
  return useQuery({
    queryKey: expertConsultationKeys.freeSlots(reviewId, attempt),
    queryFn: ({ signal }) => expertConsultationApi.freeSlots(reviewId, attempt, signal),
    enabled,
    retry: false,
    refetchInterval: 15_000,
  });
}
