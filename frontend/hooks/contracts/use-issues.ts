"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { issuesApi } from "@/lib/api/issues";
import { isApiClientError } from "@/lib/api/client";
import { issueKeys } from "@/lib/query-keys/contracts";
import type { ApprovalAction, ContractIssues, IssueDecisionKind } from "@/types/issues";
import type { CriterionSource } from "@/types/criteria";

const staleCodes = new Set(["APPROVAL_LOCKED", "ISSUE_NOT_OPEN", "APPROVAL_ALREADY_SUBMITTED", "APPROVAL_ALREADY_APPROVED", "APPROVAL_NOT_SUBMITTED", "ISSUES_NOT_READY"]);

export function useContractIssues(contractId: string) {
  return useQuery({
    queryKey: issueKeys.list(contractId),
    queryFn: ({ signal }) => issuesApi.list(contractId, signal),
    enabled: Boolean(contractId),
  });
}

function useIssueMutation<TInput>(contractId: string, run: (input: TInput) => Promise<ContractIssues>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (data) => {
      queryClient.setQueryData(issueKeys.list(contractId), data);
      void queryClient.invalidateQueries({ queryKey: issueKeys.negotiation(contractId) });
    },
    onError: (error) => {
      if (isApiClientError(error) && error.serverCode && staleCodes.has(error.serverCode)) {
        void queryClient.invalidateQueries({ queryKey: issueKeys.list(contractId) });
      }
    },
  });
}

export function useDecideIssue(contractId: string) {
  return useIssueMutation(contractId, (input: { code: string; source: CriterionSource; decision: IssueDecisionKind; note?: string }) =>
    issuesApi.decide(contractId, input.code, { source: input.source, decision: input.decision, ...(input.note ? { note: input.note } : {}) }));
}

export function useClearIssueDecision(contractId: string) {
  return useIssueMutation(contractId, (input: { code: string; source: CriterionSource }) =>
    issuesApi.clear(contractId, input.code, input.source));
}

export function useNegotiation(contractId: string, enabled: boolean) {
  return useQuery({
    queryKey: issueKeys.negotiation(contractId),
    queryFn: ({ signal }) => issuesApi.negotiation(contractId, signal),
    enabled: Boolean(contractId) && enabled,
    retry: false,
  });
}

export function useUpdateProposal(contractId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { code: string; source: CriterionSource; revisedText: string | null; reason: string | null }) =>
      issuesApi.updateProposal(contractId, input.code, { source: input.source, revisedText: input.revisedText, reason: input.reason }),
    onSuccess: (data) => queryClient.setQueryData(issueKeys.negotiation(contractId), data),
    onError: (error) => {
      if (isApiClientError(error) && error.serverCode === "NOT_A_CHANGE_REQUEST") {
        void queryClient.invalidateQueries({ queryKey: issueKeys.negotiation(contractId) });
        void queryClient.invalidateQueries({ queryKey: issueKeys.list(contractId) });
      }
    },
  });
}

export function useDownloadNegotiation(contractId: string) {
  return useMutation({ mutationFn: () => issuesApi.downloadNegotiation(contractId) });
}

export function useApprovalAction(contractId: string) {
  return useIssueMutation(contractId, (input: { action: ApprovalAction; note?: string }) =>
    issuesApi.approval(contractId, input.action, input.note));
}
