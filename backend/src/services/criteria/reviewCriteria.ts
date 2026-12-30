import type { CRITERION_OUTCOMES, CRITERION_SOURCES } from '../../models/review.model';
import { DOCUMENT_CHECK_CODES, DOCUMENT_CHECKS } from './documentChecks.data';
import type { CheckResult, CriteriaSetEvaluation, ResultBasis } from './criteriaSetEvaluation.service';
import { FAILED_CHECK_LABELS, IssueGroup, NOT_CHECKED_LABEL, UNVERIFIED_COMPLIANCE_LABEL } from './criteriaSetSchema';

export const PASSED_LABEL = 'Đạt';
export const NOT_APPLICABLE_LABEL = 'Không áp dụng';
export const DOCUMENT_TOPIC = 'Kiểm tra toàn văn';

type CriterionOutcome = (typeof CRITERION_OUTCOMES)[number];

export interface CriterionResult {
  code: string;
  source: (typeof CRITERION_SOURCES)[number];
  group: IssueGroup;
  topic: string;
  title: string;
  outcome: CriterionOutcome;
  label: string;
  reason?: string;
  clauseIndex?: number;
  observed?: number | boolean;
  limit?: number;
  limitKind?: 'at_most' | 'at_least';
  unit?: string;
  basisKind: ResultBasis['kind'];
  occurrences?: number;
  industry?: string;
}

export function criterionLabel(group: IssueGroup, outcome: CriterionOutcome) {
  switch (outcome) {
    case 'passed':
      return PASSED_LABEL;
    case 'failed':
      return FAILED_CHECK_LABELS[group];
    case 'not_applicable':
      return NOT_APPLICABLE_LABEL;
    case 'not_checked':
      return NOT_CHECKED_LABEL;
    case 'unverified':
      return UNVERIFIED_COMPLIANCE_LABEL;
  }
}

function criteriaSetCriterion(result: CheckResult): CriterionResult {
  const observed = typeof result.observed === 'number' || typeof result.observed === 'boolean' ? result.observed : undefined;
  const unit = observed === undefined ? undefined : Object.values(result.fields)[0]?.unit || undefined;
  return {
    code: result.code,
    source: result.group === 'policy' ? 'company' : 'criteria_set',
    group: result.group,
    topic: result.topic,
    title: result.title,
    outcome: result.outcome,
    label: criterionLabel(result.group, result.outcome),
    reason: result.reason,
    clauseIndex: result.clauseIndex,
    observed,
    limit: result.limit,
    limitKind: result.limitKind,
    unit,
    basisKind: result.basis.kind,
    industry: result.industry,
  };
}

function documentCriterion(code: (typeof DOCUMENT_CHECK_CODES)[number], evaluation: CriteriaSetEvaluation): CriterionResult {
  const check = DOCUMENT_CHECKS[code];
  const found = evaluation.documentFindings.filter((finding) => finding.code === code);
  const outcome = found.length ? 'failed' : 'passed';
  return {
    code,
    source: 'document',
    group: check.group,
    topic: DOCUMENT_TOPIC,
    title: check.title,
    outcome,
    label: criterionLabel(check.group, outcome),
    clauseIndex: found[0]?.clauseIndex,
    basisKind: check.basis.kind,
    occurrences: found.length || undefined,
  };
}

export function buildCriteria(evaluation: CriteriaSetEvaluation): CriterionResult[] {
  return [
    ...evaluation.results.map(criteriaSetCriterion),
    ...DOCUMENT_CHECK_CODES.map((code) => documentCriterion(code, evaluation)),
  ];
}
