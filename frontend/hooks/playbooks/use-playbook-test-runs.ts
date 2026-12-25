"use client";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { playbooksApi } from "@/lib/api/playbooks";
import { playbookKeys } from "@/lib/query-keys/playbooks";
import { playbookTestRunPath } from "@/config/playbooks";

const RUNNING = new Set(["queued", "running"]);

export function usePlaybookTestRuns() {
  const client = useQueryClient();
  const router = useRouter();
  const meta = useQuery({ queryKey: playbookKeys.meta, queryFn: playbooksApi.meta, staleTime: 5 * 60_000 });
  const runs = useQuery({
    queryKey: playbookKeys.testRuns,
    queryFn: playbooksApi.testRuns,
    refetchInterval: (query) => (query.state.data?.some((run) => RUNNING.has(run.status)) ? 5000 : false),
  });
  const start = useMutation({
    mutationFn: playbooksApi.startTestRun,
    onSuccess: async (run) => {
      await client.invalidateQueries({ queryKey: playbookKeys.testRuns });
      router.push(playbookTestRunPath(run.id));
    },
  });
  return { meta, runs, start };
}

export function usePlaybookTestRun(id: string) {
  const client = useQueryClient();
  const router = useRouter();
  const meta = useQuery({ queryKey: playbookKeys.meta, queryFn: playbooksApi.meta, staleTime: 5 * 60_000 });
  const run = useQuery({
    queryKey: playbookKeys.testRun(id),
    queryFn: () => playbooksApi.testRun(id),
    refetchInterval: (query) => (query.state.data && RUNNING.has(query.state.data.status) ? 3000 : false),
  });
  const rerun = useMutation({
    mutationFn: () => {
      const current = run.data;
      if (!current) throw new Error("Chưa tải xong lần chạy thử.");
      return playbooksApi.startTestRun({
        contractType: current.contractType,
        ourParty: current.ourParty ?? undefined,
        industry: current.industry ?? undefined,
        sourceRunId: current.id,
      });
    },
    onSuccess: async (next) => {
      await Promise.all([
        client.invalidateQueries({ queryKey: playbookKeys.testRuns }),
        client.invalidateQueries({ queryKey: playbookKeys.candidate }),
      ]);
      router.push(playbookTestRunPath(next.id));
    },
  });
  return { meta, run, rerun };
}
