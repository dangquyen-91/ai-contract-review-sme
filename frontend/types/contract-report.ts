import type { CriterionSource } from "@/types/criteria";
import type { ApprovalStatus, IssuePerson } from "@/types/issues";

export type ContractReport = {
  generatedAt: string;
  contractType: string | null;
  overview: {
    contracts: number;
    reviewed: number;
    approval: Record<ApprovalStatus, number>;
    openIssues: number;
    undecided: number;
    requestChange: number;
    acceptRisk: number;
  };
  pendingApprovals: {
    contractId: string;
    title: string;
    contractType: string | null;
    versionNumber: number;
    submittedBy: IssuePerson;
    submittedAt: string | null;
    waitingDays: number | null;
  }[];
  acceptedRisks: {
    total: number;
    byCriterion: { code: string; source: CriterionSource; title: string; contracts: number }[];
    items: {
      contractId: string;
      title: string;
      contractType: string | null;
      versionNumber: number;
      code: string;
      source: CriterionSource;
      criterion: string;
      reason: string | null;
      decidedBy: IssuePerson;
      approvedBy: IssuePerson;
      approvedAt: string | null;
    }[];
  };
  topFailed: {
    contractType: string;
    reviewedContracts: number;
    criteria: { code: string; source: CriterionSource; topic: string; title: string; failedContracts: number; failedRate: number | null }[];
  }[];
  negotiation: {
    contracts: number;
    resolved: number;
    remaining: number;
    new: number;
    resolvedWithoutClauseChange: number;
    resolvedRate: number | null;
    byCriterion: { code: string; source: CriterionSource; title: string; resolved: number; remaining: number; resolvedRate: number | null }[];
    items: {
      contractId: string;
      title: string;
      contractType: string | null;
      fromVersionNumber: number;
      toVersionNumber: number;
      sameBasis: boolean;
      resolved: number;
      remaining: number;
      new: number;
      resolvedWithoutClauseChange: number;
      resolvedRate: number | null;
    }[];
  };
};
