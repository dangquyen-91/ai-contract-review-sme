import { apiRequest } from "@/lib/api/client";
import type { ApprovalAction, ContractIssues, IssueDecisionKind } from "@/types/issues";
import type { CriterionSource } from "@/types/criteria";

export const issuesApi = {
  list(contractId: string, signal?: AbortSignal) {
    return apiRequest<ContractIssues>({ url: `/contracts/${contractId}/issues`, signal });
  },
  decide(contractId: string, code: string, body: { source: CriterionSource; decision: IssueDecisionKind; note?: string }) {
    return apiRequest<ContractIssues>({ url: `/contracts/${contractId}/issues/${encodeURIComponent(code)}`, method: "PUT", data: body });
  },
  clear(contractId: string, code: string, source: CriterionSource) {
    return apiRequest<ContractIssues>({ url: `/contracts/${contractId}/issues/${encodeURIComponent(code)}`, method: "DELETE", params: { source } });
  },
  approval(contractId: string, action: ApprovalAction, note?: string) {
    return apiRequest<ContractIssues>({ url: `/contracts/${contractId}/approval/${action}`, method: "POST", data: note ? { note } : {} });
  },
};
