"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { playbooksApi } from "@/lib/api/playbooks";
import { playbookKeys } from "@/lib/query-keys/playbooks";

export function usePlaybookReleases() {
  return useQuery({ queryKey: playbookKeys.releases, queryFn: playbooksApi.releases });
}

export function usePlaybookRelease(id: string) {
  const client = useQueryClient();
  const release = useQuery({ queryKey: playbookKeys.release(id), queryFn: () => playbooksApi.release(id) });
  const activate = useMutation({
    mutationFn: () => playbooksApi.activate(id),
    onSuccess: async ({ release: activated, previousRelease }) => {
      toast.success(
        `Đã áp dụng lại phiên bản ${activated.version}${previousRelease ? `; phiên bản ${previousRelease.version} ngừng áp dụng` : ""}`,
      );
      await client.invalidateQueries({ queryKey: playbookKeys.all });
    },
  });
  return { release, activate };
}

export function usePlaybookLegalCheck() {
  const client = useQueryClient();
  const meta = useQuery({ queryKey: playbookKeys.meta, queryFn: playbooksApi.meta, staleTime: 5 * 60_000 });
  const legalCheck = useQuery({ queryKey: playbookKeys.legalCheck, queryFn: playbooksApi.legalCheck });
  const refresh = useMutation({
    mutationFn: playbooksApi.refreshLegalCheck,
    onSuccess: async (data) => {
      client.setQueryData(playbookKeys.legalCheck, data);
      await client.invalidateQueries({ queryKey: playbookKeys.releases });
      toast.success("Đã kiểm tra lại các điều luật trích dẫn");
    },
  });
  return { meta, legalCheck, refresh };
}
