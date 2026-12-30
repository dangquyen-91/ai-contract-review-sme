"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { isApiClientError } from "@/lib/api/client";
import { criteriaSetsApi } from "@/lib/api/criteria-sets";
import { criteriaSetKeys } from "@/lib/query-keys/criteria-sets";
import type { CriteriaSetReleaseSummary } from "@/types/criteria-sets";

export function useCriteriaSetPublish() {
  const client = useQueryClient();
  const candidate = useQuery({ queryKey: criteriaSetKeys.candidate, queryFn: criteriaSetsApi.candidate, refetchOnWindowFocus: false });
  const [published, setPublished] = useState<CriteriaSetReleaseSummary | null>(null);
  const publish = useMutation({
    mutationFn: (notes: string) => {
      const data = candidate.data;
      if (!data) throw new Error("Chưa có kết quả kiểm tra.");
      return criteriaSetsApi.publish(data.baseReleaseId, data.unitRevisions, notes.trim() || undefined);
    },
    onSuccess: async ({ release }) => {
      setPublished(release);
      toast.success(`Đã áp dụng phiên bản ${release.version}`);
      await client.invalidateQueries({ queryKey: criteriaSetKeys.all });
    },
    onError: async (error) => {
      if (isApiClientError(error) && ["CRITERIA_SET_CANDIDATE_CHANGED", "CRITERIA_SET_TEST_RUN_REQUIRED", "CRITERIA_SET_INVALID"].includes(error.serverCode ?? "")) {
        await candidate.refetch();
      }
    },
  });
  const data = candidate.data;
  const canPublish = Boolean(data && data.valid && !data.nothingToPublish && data.testRun.satisfied);
  return { candidate, publish, published, canPublish };
}
