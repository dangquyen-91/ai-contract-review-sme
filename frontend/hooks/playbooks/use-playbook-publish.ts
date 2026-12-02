"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { isApiClientError } from "@/lib/api/client";
import { playbooksApi } from "@/lib/api/playbooks";
import { playbookKeys } from "@/lib/query-keys/playbooks";
import type { PlaybookReleaseSummary } from "@/types/playbooks";

export function usePlaybookPublish() {
  const client = useQueryClient();
  const candidate = useQuery({ queryKey: playbookKeys.candidate, queryFn: playbooksApi.candidate, refetchOnWindowFocus: false });
  const [published, setPublished] = useState<PlaybookReleaseSummary | null>(null);
  const publish = useMutation({
    mutationFn: (notes: string) => {
      const data = candidate.data;
      if (!data) throw new Error("Chưa có kết quả kiểm tra.");
      return playbooksApi.publish(data.baseReleaseId, data.unitRevisions, notes.trim() || undefined);
    },
    onSuccess: async ({ release }) => {
      setPublished(release);
      toast.success(`Đã áp dụng phiên bản ${release.version}`);
      await client.invalidateQueries({ queryKey: playbookKeys.all });
    },
    onError: async (error) => {
      if (isApiClientError(error) && ["PLAYBOOK_CANDIDATE_CHANGED", "PLAYBOOK_TEST_RUN_REQUIRED", "PLAYBOOK_INVALID"].includes(error.serverCode ?? "")) {
        await candidate.refetch();
      }
    },
  });
  const data = candidate.data;
  const canPublish = Boolean(data && data.valid && !data.nothingToPublish && data.testRun.satisfied);
  return { candidate, publish, published, canPublish };
}
