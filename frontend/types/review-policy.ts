export type PolicyTestKind = "stated" | "at_most" | "at_least" | "is_true" | "is_false" | "clause_present";

export type PolicyTest = { kind: PolicyTestKind; field?: string; limit?: number; clauseType?: string };

export type PolicyRuleInput = {
  code?: string;
  contractType: string;
  party?: string;
  title?: string;
  reason?: string;
  baseCheck?: string;
  test: PolicyTest;
};

export type PolicyRule = PolicyRuleInput & {
  code: string;
  title: string;
  contractTypeName?: string;
  partyName?: string;
  field?: { key: string; label: string; unit: string; topic: string };
  clauseTypeName?: string;
  base?: { code: string; title: string; kind: "at_most" | "at_least"; limits: number[]; basisKind: string };
  stale?: string;
};

export type ReviewPolicy = {
  revision: number;
  updatedAt: string | null;
  updatedBy: string | null;
  rules: PolicyRule[];
};

export type PolicyRuleSummary = {
  code: string;
  title: string;
  contractType: string;
  contractTypeName?: string;
  party?: string;
  partyName?: string;
  reason?: string;
  baseCheck?: string;
  test: PolicyTest;
  fieldLabel?: string;
  unit?: string;
  clauseTypeName?: string;
};

export type ReviewPolicyHistoryEvent = {
  _id: string;
  revision: number | null;
  ruleCount: number | null;
  actor: { id: string | null; name: string | null; email: string | null };
  actorRole: string;
  detailed: boolean;
  added: PolicyRuleSummary[];
  removed: PolicyRuleSummary[];
  changed: { before: PolicyRuleSummary; after: PolicyRuleSummary }[];
  createdAt: string;
};

export type ReviewPolicyHistory = {
  items: ReviewPolicyHistoryEvent[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

export type PolicyField = {
  key: string;
  label: string;
  kind: string;
  unit: string;
  numeric: boolean;
  boolean: boolean;
  topic: string;
};

export type PolicyBaseCheck = {
  code: string;
  title: string;
  field: string;
  kind: "at_most" | "at_least";
  limits: number[];
  loosest: number;
  basisKind: string;
  partyRoles?: string[];
};

export type PolicyContractTypeOptions = {
  contractType: { code: string; name: string };
  parties: { code: string; name: string }[];
  fields: PolicyField[];
  checks: PolicyBaseCheck[];
};

export type ReviewPolicyOptions = {
  criteriaSetVersion: string;
  industry: { code: string; name: string } | null;
  testKinds: { code: PolicyTestKind; label: string; needsField: boolean; fieldKind: "text" | "numeric" | "boolean" | null }[];
  clauseTypes: { code: string; name: string }[];
  contractTypes: PolicyContractTypeOptions[];
};
