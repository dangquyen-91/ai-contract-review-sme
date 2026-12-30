export type CriterionGroup = "clarity" | "completeness" | "balance" | "compliance" | "drafting" | "policy";

export type CriterionOutcome = "passed" | "failed" | "not_applicable" | "not_checked" | "unverified";

export type CriterionSource = "criteria_set" | "company" | "document";

export type CriterionBasisKind = "law" | "criterion" | "practice" | "policy" | "company";

export type ReviewCriterion = {
  code: string;
  source: CriterionSource;
  group: CriterionGroup;
  topic: string;
  title: string;
  outcome: CriterionOutcome;
  label: string;
  reason?: string;
  clauseIndex?: number;
  clauseTitle?: string;
  observed?: number | boolean;
  limit?: number;
  limitKind?: "at_most" | "at_least";
  unit?: string;
  basisKind: CriterionBasisKind;
  occurrences?: number;
  industry?: string;
};

export type ReviewCriteria = {
  reviewId: string;
  status: string;
  available: boolean;
  summary: { total: number; passed: number; failed: number; notApplicable: number; notChecked: number; unverified: number };
  topics: { topic: string; criteria: ReviewCriterion[] }[];
};

export type CriterionThreshold = {
  kind: "at_most" | "at_least";
  field: string;
  unit: string;
  limit?: number;
  tiers?: { limit: number; when: string }[];
};

export type CriterionDefinition = {
  code: string;
  group: CriterionGroup;
  failedLabel: string;
  title: string;
  question?: string;
  whyItMatters: string;
  basis: { kind: CriterionBasisKind; label: string; statement: string; legalRefs: string[] };
  threshold?: CriterionThreshold;
  conditions: string[];
  applies: "yes" | "conditional" | "other_party";
  notes: string[];
  industry?: { code: string; name: string };
};

export type CriteriaScope = {
  contractType: { code: string; name: string };
  industry: { code: string; name: string } | null;
  party: { code: string; name: string } | null;
  parties: { code: string; name: string }[];
  criteriaSetVersion: string;
  summary: { total: number; applicable: number; conditional: number; otherParty: number };
  requiredContent: { legalRef: string; content: string; binding: string; checks: string[]; notChecked?: string }[];
  topics: {
    topic: string;
    scope: "always" | "when_clause_present";
    clauseTypes: { code: string; name: string }[];
    criteria: CriterionDefinition[];
  }[];
};
