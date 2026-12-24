"use client";

import { useQuery } from "@tanstack/react-query";
import { getContractReport } from "@/lib/api/reports";

export function useContractReport(contractType?: string, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ["reports", "contracts", contractType ?? ""],
    queryFn: ({ signal }) => getContractReport(contractType, signal),
    placeholderData: (previous) => previous,
    enabled,
  });
}
