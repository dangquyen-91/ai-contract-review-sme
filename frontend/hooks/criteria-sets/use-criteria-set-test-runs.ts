"use client";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { criteriaSetsApi } from "@/lib/api/criteria-sets";
import { criteriaSetKeys } from "@/lib/query-keys/criteria-sets";
import { criteriaSetTestRunPath } from "@/config/criteria-sets";

const RUNNING = new Set(["queued", "running"]);

export function useCriteriaSetTestRuns() {
  const client = useQueryClient();
  const router = useRouter();
  const meta = useQuery({ queryKey: criteriaSetKeys.meta, queryFn: criteriaSetsApi.meta, staleTime: 5 * 60_000 });
  const runs = useQuery({
    queryKey: criteriaSetKeys.testRuns,
    queryFn: criteriaSetsApi.testRuns,
    refetchInterval: (query) => (query.state.data?.some((run) => RUNNING.has(run.status)) ? 5000 : false),
  });
  const start = useMutation({
    mutationFn: criteriaSetsApi.startTestRun,
    onSuccess: async (run) => {
      await client.invalidateQueries({ queryKey: criteriaSetKeys.testRuns });
      router.push(criteriaSetTestRunPath(run.id));
    },
  });
  return { meta, runs, start };
}

export function useCriteriaSetTestRun(id: string) {
  const client = useQueryClient();
  const router = useRouter();
  const meta = useQuery({ queryKey: criteriaSetKeys.meta, queryFn: criteriaSetsApi.meta, staleTime: 5 * 60_000 });
  const run = useQuery({
    queryKey: criteriaSetKeys.testRun(id),
    queryFn: () => criteriaSetsApi.testRun(id),
    refetchInterval: (query) => (query.state.data && RUNNING.has(query.state.data.status) ? 3000 : false),
  });
  const rerun = useMutation({
    mutationFn: () => {
      const current = run.data;
      if (!current) throw new Error("Chưa tải xong lần chạy thử.");
      return criteriaSetsApi.startTestRun({
        contractType: current.contractType,
        ourParty: current.ourParty ?? undefined,
        industry: current.industry ?? undefined,
        sourceRunId: current.id,
      });
    },
    onSuccess: async (next) => {
      await Promise.all([
        client.invalidateQueries({ queryKey: criteriaSetKeys.testRuns }),
        client.invalidateQueries({ queryKey: criteriaSetKeys.candidate }),
      ]);
      router.push(criteriaSetTestRunPath(next.id));
    },
  });
  return { meta, run, rerun };
}
