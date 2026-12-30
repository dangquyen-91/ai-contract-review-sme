"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { criteriaSetsApi } from "@/lib/api/criteria-sets";
import { criteriaSetKeys } from "@/lib/query-keys/criteria-sets";

export function useCriteriaSetReleases() {
  return useQuery({ queryKey: criteriaSetKeys.releases, queryFn: criteriaSetsApi.releases });
}

export function useCriteriaSetRelease(id: string) {
  const client = useQueryClient();
  const release = useQuery({ queryKey: criteriaSetKeys.release(id), queryFn: () => criteriaSetsApi.release(id) });
  const activate = useMutation({
    mutationFn: () => criteriaSetsApi.activate(id),
    onSuccess: async ({ release: activated, previousRelease }) => {
      toast.success(
        `Đã áp dụng lại phiên bản ${activated.version}${previousRelease ? `; phiên bản ${previousRelease.version} ngừng áp dụng` : ""}`,
      );
      await client.invalidateQueries({ queryKey: criteriaSetKeys.all });
    },
  });
  return { release, activate };
}

export function useCriteriaSetLegalCheck() {
  const client = useQueryClient();
  const meta = useQuery({ queryKey: criteriaSetKeys.meta, queryFn: criteriaSetsApi.meta, staleTime: 5 * 60_000 });
  const legalCheck = useQuery({ queryKey: criteriaSetKeys.legalCheck, queryFn: criteriaSetsApi.legalCheck });
  const refresh = useMutation({
    mutationFn: criteriaSetsApi.refreshLegalCheck,
    onSuccess: async (data) => {
      client.setQueryData(criteriaSetKeys.legalCheck, data);
      await client.invalidateQueries({ queryKey: criteriaSetKeys.releases });
      toast.success("Đã kiểm tra lại các điều luật trích dẫn");
    },
  });
  return { meta, legalCheck, refresh };
}
