import type { CriterionOutcome, CriterionSource } from "@/types/criteria";

export type IssueDecisionKind = "request_change" | "accept_risk";
export type ApprovalStatus = "none" | "submitted" | "approved" | "rejected" | "withdrawn" | "outdated";
export type ApprovalAction = "submit" | "approve" | "reject";

export type IssuePerson = { id: string; name: string | null } | null;

export type IssueDecisionView = {
  decision: IssueDecisionKind;
  label: string;
  note: string | null;
  decidedBy: IssuePerson;
  decidedAt: string;
  versionNumber: number | null;
};

export type IssueAlsoFailed = {
  code: string;
  title: string;
  limit: number | null;
  limitKind: "at_most" | "at_least" | null;
  unit: string | null;
};

export type ContractIssue = {
  code: string;
  source: CriterionSource;
  topic: string;
  title: string;
  outcome: Extract<CriterionOutcome, "failed" | "unverified">;
  label: string;
  reason: string | null;
  observed: number | boolean | null;
  limit: number | null;
  unit: string | null;
  clauseIndex: number | null;
  alsoFailed: (IssueAlsoFailed & { source: CriterionSource; label: string; policyReason: string | null })[];
  decision: (IssueDecisionView & { carried: boolean; needsReview: boolean; needsReviewLabel: string | null }) | null;
};

export type ClosedIssueDecision = IssueDecisionView & { code: string; source: CriterionSource; title: string };

export type IssueReadiness = {
  total: number;
  undecided: number;
  requestChange: number;
  acceptRisk: number;
  needsReview: number;
  ready: boolean;
};

export type ContractApproval = {
  status: ApprovalStatus;
  label: string;
  versionNumber: number | null;
  submittedBy: IssuePerson;
  submittedAt: string | null;
  decidedBy: IssuePerson;
  decidedAt: string | null;
  note: string | null;
  acceptedRisks: { code: string; source: CriterionSource; title: string; note: string | null; decidedBy: IssuePerson }[];
};

export type ContractIssues = {
  contractId: string;
  ownerType: "organization" | "personal";
  versionId: string;
  versionNumber: number;
  reviewId: string | null;
  available: boolean;
  unavailableReason: "NOT_REVIEWED" | "CRITERIA_UNAVAILABLE" | null;
  readiness: IssueReadiness;
  issues: ContractIssue[];
  closed: ClosedIssueDecision[];
  approval: ContractApproval | null;
};

export type NegotiationItem = {
  number: number;
  code: string;
  source: CriterionSource;
  title: string;
  clause: { index: number; title: string | null } | null;
  kind: "amend" | "add";
  currentText: string | null;
  revisedText: string | null;
  reason: string | null;
  references: string[];
  edited: { revisedText: boolean; reason: boolean };
  suggested: { revisedText: string | null; reason: string | null };
  needsContent: boolean;
  needsContentLabel: string | null;
  needsReview: boolean;
  alsoFailed: IssueAlsoFailed[];
};

export type Negotiation = {
  contractId: string;
  title: string;
  versionNumber: number;
  reviewId: string | null;
  items: NegotiationItem[];
  summary: { total: number; needsContent: number; needsReview: number; exportable: boolean };
};
