import { ApiClientError, apiRequest, refreshSession } from "@/lib/api/client";
import type { ApprovalAction, ContractIssues, IssueDecisionKind, Negotiation } from "@/types/issues";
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
  negotiation(contractId: string, signal?: AbortSignal) {
    return apiRequest<Negotiation>({ url: `/contracts/${contractId}/negotiation`, signal });
  },
  updateProposal(contractId: string, code: string, body: { source: CriterionSource; revisedText: string | null; reason: string | null }) {
    return apiRequest<Negotiation>({ url: `/contracts/${contractId}/issues/${encodeURIComponent(code)}/proposal`, method: "PUT", data: body });
  },
  async downloadNegotiation(contractId: string) {
    const url = `/api/contracts/${contractId}/negotiation/docx`;
    let response = await fetch(url, { credentials: "same-origin", cache: "no-store" });
    if (response.status === 401) {
      await refreshSession();
      response = await fetch(url, { credentials: "same-origin", cache: "no-store" });
    }
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      throw new ApiClientError(payload?.error?.message ?? "Chưa tải được thư đề nghị sửa đổi.", {
        status: response.status,
        serverCode: payload?.error?.code,
        meta: payload?.error?.meta,
      });
    }
    const disposition = response.headers.get("Content-Disposition") ?? "";
    const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? "de-nghi-sua-doi.docx";
    const href = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = href;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  },
  approval(contractId: string, action: ApprovalAction, note?: string) {
    return apiRequest<ContractIssues>({ url: `/contracts/${contractId}/approval/${action}`, method: "POST", data: note ? { note } : {} });
  },
};
