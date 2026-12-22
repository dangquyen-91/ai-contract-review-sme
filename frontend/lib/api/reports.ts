import { apiRequest } from "./client";
import type { OperationalReport, ReportFilters } from "@/types/reports";
import type { ContractReport } from "@/types/contract-report";

export function getReport(filters: ReportFilters, signal?: AbortSignal) {
  return apiRequest<OperationalReport>({
    url: "/reports",
    params: filters,
    signal,
    timeout: 35000,
  });
}

export function getContractReport(contractType: string | undefined, signal?: AbortSignal) {
  return apiRequest<ContractReport>({
    url: "/reports/contracts",
    params: contractType ? { contractType } : undefined,
    signal,
    timeout: 35000,
  });
}
