import type { CriterionResult } from '../playbook/reviewCriteria';

export interface PolicyLink {
  code: string;
  baseCheck?: string | null;
  reason?: string | null;
}

export type AbsorbedIssue = CriterionResult & { policyReason?: string };

export type OpenIssue = CriterionResult & { absorbed?: AbsorbedIssue[] };

export const keyOf = (item: { source: string; code: string }) => `${item.source}:${item.code}`;

export const isOpenIssue = (item: CriterionResult) =>
  item.outcome === 'failed' || item.outcome === 'unverified';

export function openIssuesOf(criteria: CriterionResult[], rules: PolicyLink[] | null | undefined): OpenIssue[] {
  const open = criteria.filter(isOpenIssue);
  const merged = new Set<CriterionResult>();
  const absorbedBy = new Map<string, AbsorbedIssue[]>();
  for (const rule of rules ?? []) {
    if (!rule.baseCheck) continue;
    const company = open.find((item) => item.source === 'company' && item.code === rule.code && item.outcome === 'failed');
    const base = open.find((item) => item.source === 'playbook' && item.code === rule.baseCheck && item.outcome === 'failed');
    if (!company || !base) continue;
    merged.add(company);
    absorbedBy.set(keyOf(base), [
      ...(absorbedBy.get(keyOf(base)) ?? []),
      { ...company, ...(rule.reason ? { policyReason: rule.reason } : {}) },
    ]);
  }
  return open
    .filter((item) => !merged.has(item))
    .map((item) => {
      const absorbed = absorbedBy.get(keyOf(item));
      return absorbed ? { ...item, absorbed } : item;
    });
}

export const issueKeys = (issue: OpenIssue) => [keyOf(issue), ...(issue.absorbed ?? []).map(keyOf)];

export function decisionFor<T extends { source: string; code: string }>(decisions: T[], issue: OpenIssue): T | undefined {
  for (const key of issueKeys(issue)) {
    const decision = decisions.find((entry) => keyOf(entry) === key);
    if (decision) return decision;
  }
  return undefined;
}
