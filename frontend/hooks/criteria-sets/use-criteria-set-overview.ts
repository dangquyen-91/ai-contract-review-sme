"use client";
import { useQuery } from "@tanstack/react-query";
import { criteriaSetsApi } from "@/lib/api/criteria-sets";
import { criteriaSetKeys } from "@/lib/query-keys/criteria-sets";

export function useCriteriaSetOverview() {
  const units = useQuery({ queryKey: criteriaSetKeys.units, queryFn: () => criteriaSetsApi.units() });
  const releases = useQuery({ queryKey: criteriaSetKeys.releases, queryFn: criteriaSetsApi.releases });
  const legalCheck = useQuery({ queryKey: criteriaSetKeys.legalCheck, queryFn: criteriaSetsApi.legalCheck });
  const activeRelease = releases.data?.find((release) => release.status === "active") ?? null;
  const pendingUnits = units.data?.filter((unit) => unit.hasUnpublishedChanges) ?? [];
  return { units, releases, legalCheck, activeRelease, pendingUnits };
}
