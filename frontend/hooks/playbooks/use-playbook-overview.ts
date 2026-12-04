"use client";
import { useQuery } from "@tanstack/react-query";
import { playbooksApi } from "@/lib/api/playbooks";
import { playbookKeys } from "@/lib/query-keys/playbooks";

export function usePlaybookOverview() {
  const units = useQuery({ queryKey: playbookKeys.units, queryFn: () => playbooksApi.units() });
  const releases = useQuery({ queryKey: playbookKeys.releases, queryFn: playbooksApi.releases });
  const legalCheck = useQuery({ queryKey: playbookKeys.legalCheck, queryFn: playbooksApi.legalCheck });
  const activeRelease = releases.data?.find((release) => release.status === "active") ?? null;
  const pendingUnits = units.data?.filter((unit) => unit.hasUnpublishedChanges) ?? [];
  return { units, releases, legalCheck, activeRelease, pendingUnits };
}
