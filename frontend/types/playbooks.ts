export type PlaybookUnitKind = "facts" | "clause" | "contract";
export type PlaybookUnitStatus = "active" | "retired";
export type CheckGroup = "clarity" | "completeness" | "balance" | "compliance";
export type CheckReviewStatus = "draft" | "approved" | "rejected";
export type BasisKind = "law" | "criterion" | "practice" | "policy";
export type Aspect = "who" | "what" | "how_much" | "when" | "where" | "how" | "condition";
export type FieldKind =
  | "party"
  | "text"
  | "money"
  | "number"
  | "percent"
  | "interest_rate"
  | "months"
  | "days"
  | "hours"
  | "date_or_event"
  | "boolean";
export type CheckTestKind =
  | "stated"
  | "all_stated"
  | "at_most"
  | "at_least"
  | "at_most_tiered"
  | "at_least_tiered"
  | "fails_when_all"
  | "clause_present";
export type ConditionOp = "greater_than" | "less_than" | "is_true" | "not_stated";

export type PlaybookFact = {
  code: string;
  label: string;
  extraction: string;
};

export type EvidenceStandard = "standard" | "strict";

export type PlaybookField = {
  key: string;
  label: string;
  aspect: Aspect;
  kind: FieldKind;
  deferrable?: boolean;
  evidenceStandard?: EvidenceStandard;
  extraction: string;
};

export type LegalArticleRef = {
  sourceCode: string;
  article: number;
  clause?: number;
  verifyText: string;
};

export type LimitTier = { facts: string[]; limit: number };

export type FieldCondition = { field: string; op: ConditionOp; value?: number };

export type CheckTest =
  | { kind: "stated"; field: string }
  | { kind: "all_stated"; fields: string[] }
  | { kind: "at_most" | "at_least"; field: string; limit: number }
  | { kind: "at_most_tiered" | "at_least_tiered"; field: string; tiers: LimitTier[]; absoluteLimit?: number }
  | { kind: "fails_when_all"; conditions: FieldCondition[] }
  | { kind: "clause_present"; clauseType: string };

export type CheckBasis = {
  kind: BasisKind;
  statement: string;
  articles?: LegalArticleRef[];
  references?: LegalArticleRef[];
};

export type FallbackRule = {
  contractTypes: string[];
  facts?: string[];
  statement: string;
  article: LegalArticleRef;
};

export type PlaybookCheck = {
  code: string;
  group: CheckGroup;
  title: string;
  appliesTo: {
    contractTypes: string[];
    partyRoles?: string[];
    requiresUserParty?: boolean;
    facts?: string[];
    industries?: string[];
  };
  test: CheckTest;
  basis: CheckBasis;
  question?: string;
  whyItMatters: string;
  suggestion?: string;
  fallbackRules?: FallbackRule[];
  replacesRule?: string;
  review: { status: CheckReviewStatus; note?: string };
};

export type ClausePlaybookDefinition = {
  clauseTypes: string[];
  title: string;
  fields: PlaybookField[];
  notApplicable: { aspect: Aspect; reason: string }[];
  checks: PlaybookCheck[];
};

export type RequiredContentItem = {
  ref: LegalArticleRef & { point?: string };
  content: string;
  binding: "law" | "practice";
  checks: string[];
  notChecked?: string;
};

export type ContractPlaybookDefinition = {
  contractType: string;
  title: string;
  fields: PlaybookField[];
  checks: PlaybookCheck[];
  requiredContent: RequiredContentItem[];
};

export type PlaybookDefinition = PlaybookFact[] | ClausePlaybookDefinition | ContractPlaybookDefinition;

export type PlaybookUnitSummary = {
  id: string;
  kind: PlaybookUnitKind;
  key: string;
  title: string;
  status: PlaybookUnitStatus;
  revision: number;
  hasUnpublishedChanges: boolean;
  published: boolean;
  checks: number;
  approvedChecks: number;
  facts?: number;
  updatedBy: string | null;
  updatedAt: string;
};

export type PlaybookUnit = PlaybookUnitSummary & {
  draft: PlaybookDefinition;
  published: PlaybookDefinition | null;
};

export type PlaybookMeta = {
  checkGroups: { code: CheckGroup; failedLabel: string }[];
  basisKinds: { code: BasisKind; label: string }[];
  testKinds: {
    kind: CheckTestKind;
    label: string;
    params: string[];
    fieldNeed: "any" | "numeric" | "condition" | "none";
    contractPlaybookOnly?: boolean;
  }[];
  conditionOps: { op: ConditionOp; label: string; fieldNeed: string; needsValue: boolean }[];
  fieldKinds: { code: FieldKind; label: string; numeric: boolean }[];
  aspects: { code: Aspect; label: string }[];
  evidenceStandards: { code: EvidenceStandard; label: string; description: string }[];
  reviewStatuses: { code: CheckReviewStatus; label: string }[];
  clauseTypes: { code: string; name: string }[];
  contractTypes: { code: string; name: string; parties: { code: string; name: string }[]; clauseTypes: string[] }[];
  legalSources: { code: string; label: string }[];
  facts: { code: string; label: string }[];
};

export type PlaybookIssue = { path: string; message: string };

export type UnverifiedRef = {
  checkCode: string;
  sourceCode: string;
  article: number;
  clause?: number | null;
  verifyText: string;
  status: "source_unavailable" | "article_not_found" | "anchor_not_found";
};

export type ChangedItem = { code: string; title: string; parts?: string[] };

export type PlaybookChanges = {
  facts: { added: { code: string; label: string }[]; removed: { code: string; label: string }[]; changed: { code: string; label: string; parts: string[] }[] };
  playbooks: { added: { key: string; title: string }[]; removed: { key: string; title: string }[]; changed: { key: string; title: string }[] };
  checks: { added: ChangedItem[]; removed: ChangedItem[]; changed: ChangedItem[] };
  empty: boolean;
};

export type ReleaseStats = {
  facts: number;
  clausePlaybooks: number;
  contractPlaybooks: number;
  checks: number;
  approvedChecks: number;
  legalRefs: number;
  verifiedLegalRefs: number;
};

export type UnitRevision = { unitId: string; revision: number };

export type PlaybookCandidate = {
  valid: boolean;
  nothingToPublish: boolean;
  problems: string[];
  unverifiedRefs: UnverifiedRef[];
  stats: ReleaseStats;
  changes: PlaybookChanges;
  baseReleaseId: string;
  baseVersion: string;
  unitRevisions: UnitRevision[];
  pendingUnits: { id: string; title: string }[];
  testRun: {
    required: boolean;
    satisfied: boolean;
    promptFingerprint: string;
    testRunId: string | null;
    promptChanges: { facts: string[]; fields: string[] };
  };
};

export type PlaybookReleaseSummary = {
  id: string;
  version: string;
  status: "active" | "superseded";
  notes: string;
  stats: ReleaseStats;
  units: number;
  verification: {
    checkedAt: string;
    trigger: string;
    legalRefs: number;
    verifiedLegalRefs: number;
    unverifiedRefs: number;
  } | null;
  publishedBy: string | null;
  publishedAt: string;
};

export type PlaybookReleaseDetail = PlaybookReleaseSummary & {
  previousVersion: string | null;
  changes: PlaybookChanges;
};

export type PlaybookLegalCheck = {
  releaseId: string;
  version: string;
  checkedAt: string | null;
  trigger: string | null;
  legalRefs: number | null;
  verifiedLegalRefs: number | null;
  checks: {
    checkCode: string;
    title: string;
    group: string;
    unit: { id: string; title: string } | null;
    refs: Omit<UnverifiedRef, "checkCode">[];
  }[];
  requiredContent: {
    contractType: string;
    unit: { id: string; title: string } | null;
    refs: Omit<UnverifiedRef, "checkCode">[];
  }[];
};

export type TestRunStatus = "queued" | "running" | "completed" | "failed";
export type TestRunStage = "extracting" | "segmenting" | "collecting_evidence" | "evaluating_candidate" | "evaluating_active";
export type CheckOutcome = "passed" | "failed" | "not_applicable" | "not_checked" | "unverified";
export type DifferenceCause = "draft_change" | "ai_variance";

export type TestRunCoverage = {
  checks: number;
  passed: number;
  failed: number;
  notApplicable: number;
  notChecked: number;
  unverified: number;
  clauseTypesWithoutPlaybook: string[];
};

export type PlaybookTestRunSummary = {
  id: string;
  status: TestRunStatus;
  stage: TestRunStage | null;
  error: string | null;
  fileName: string;
  contractType: string;
  ourParty: string | null;
  industry?: string | null;
  baseReleaseId: string;
  baseVersion: string;
  promptFingerprint: string;
  sourceRunId: string | null;
  summary: {
    evidenceMode?: "shared" | "separate";
    clauses: number;
    candidate: TestRunCoverage;
    active: TestRunCoverage;
    checkDifferences: number;
    factDifferences: number;
    draftChangeDifferences?: number;
    aiVarianceDifferences?: number;
  } | null;
  createdBy: string;
  createdAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  expiresAt: string;
};

export type TestRunEvidence = {
  key: string;
  label: string;
  state: "stated" | "deferred" | "absent" | "uncertain";
  value: string | number | boolean | null;
  quote: string | null;
  clauseIndex: number | null;
};

export type TestRunCheckResult = {
  code: string;
  title: string;
  group: CheckGroup;
  outcome: CheckOutcome;
  label: string | null;
  clauseIndex: number | null;
  observed: string | number | boolean | null;
  limit: number | null;
  vagueTerm: string | null;
  reason: string | null;
  evidence: TestRunEvidence[];
};

export type TestRunSide = {
  version: string;
  coverage: TestRunCoverage;
  results: TestRunCheckResult[];
  facts: { code: string; label: string; value: boolean | "unknown"; quote: string | null }[];
};

export type PlaybookTestRun = PlaybookTestRunSummary & {
  matchesCurrentDraft: boolean;
  matchesCurrentPrompts: boolean;
  baseIsActive: boolean;
  canReuseText?: boolean;
  result: {
    evidenceMode?: "shared" | "separate";
    clauses: { index: number; title: string | null; category: string }[];
    candidate: TestRunSide;
    active: TestRunSide;
    differences: {
      checks: { code: string; title: string; candidate: CheckOutcome | null; active: CheckOutcome | null; cause: DifferenceCause }[];
      facts: { code: string; label: string; candidate: boolean | "unknown" | null; active: boolean | "unknown" | null; cause: DifferenceCause }[];
    };
  } | null;
};
