import type { VerifiedFinding } from "@/types/verification-workspace";
import { countFindingIssues } from "./issue-counts";

export const findingId = (finding: VerifiedFinding) => (finding.id ?? finding._id)!;

export function verificationSummary(findings: VerifiedFinding[]) {
  const totals = { confirmed: 0, adjusted: 0, rejected: 0, added: 0, pending: 0 };
  for (const finding of findings) {
    const verdict = finding.verification?.verdict;
    if (verdict) totals[verdict]++; else totals.pending++;
  }
  return { ...totals, issues: countFindingIssues(findings) };
}

export function nextPendingFinding(findings: VerifiedFinding[], after?: string | null) {
  const start = after ? findings.findIndex((item) => findingId(item) === after) : -1;
  for (let offset = 1; offset <= findings.length; offset++) {
    const item = findings[(start + offset) % findings.length];
    if (!item.verification) return item;
  }
  return undefined;
}

/** The finding before or after the current one in a list; the first or last one without a current item. */
export function adjacentFinding(findings: VerifiedFinding[], current: string | null | undefined, step: 1 | -1) {
  if (!findings.length) return undefined;
  const index = current ? findings.findIndex((item) => findingId(item) === current) : -1;
  if (index < 0) return step === 1 ? findings[0] : findings[findings.length - 1];
  return findings[Math.min(findings.length - 1, Math.max(0, index + step))];
}

export type VerificationShortcut = "next" | "previous" | "confirm" | "adjust" | "reject";
const shortcutKeys: Record<string, VerificationShortcut> = { j: "next", k: "previous", a: "confirm", e: "adjust", r: "reject" };

/** Single-letter workspace shortcuts; ignored with modifiers or while typing in a field. */
export function verificationShortcut(event: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; repeat?: boolean }, target?: { tagName?: string; isContentEditable?: boolean } | null) {
  if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return null;
  const tag = target?.tagName?.toLowerCase();
  if (target?.isContentEditable || tag === "input" || tag === "textarea" || tag === "select") return null;
  return shortcutKeys[event.key.toLowerCase()] ?? null;
}
