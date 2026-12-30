import type { CriterionBasisKind, CriterionOutcome, CriterionSource } from "@/types/criteria";

export type CompareStatus = "resolved" | "remaining" | "new" | "no_longer_checkable" | "not_comparable" | "unchanged";

export type CompareSide = {
  outcome: CriterionOutcome;
  label: string;
  reason: string | null;
  observed: number | boolean | null;
  limit: number | null;
  limitKind: "at_most" | "at_least" | null;
  unit: string | null;
  clauseIndex: number | null;
  clauseTitle: string | null;
};

export type CompareItem = {
  code: string;
  source: CriterionSource;
  topic: string;
  title: string;
  basisKind: CriterionBasisKind;
  status: CompareStatus;
  statusLabel: string;
  improved: boolean;
  improvedLabel: string | null;
  unstable: boolean;
  unstableLabel: string | null;
  onlyIn: "from" | "to" | null;
  onlyInLabel: string | null;
  from: CompareSide | null;
  to: CompareSide | null;
};

export type ComparedReview = {
  versionId: string;
  versionNumber: number;
  reviewId: string;
  finishedAt: string | null;
  criteriaSetVersion: string | null;
  policyRevision: number | null;
  industry: string | null;
};

export type VersionComparison = {
  contractId: string;
  from: ComparedReview;
  to: ComparedReview;
  sameBasis: boolean;
  basisChanges: { criteriaSet: boolean; policy: boolean; industry: boolean };
  summary: {
    resolved: number;
    remaining: number;
    improved: number;
    new: number;
    noLongerCheckable: number;
    notComparable: number;
    unchanged: number;
    unstable: number;
  };
  items: CompareItem[];
};
