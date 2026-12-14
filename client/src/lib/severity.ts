/* Finding-severity helpers shared by the PR list (FINDINGS column), the PR
   timeline and the review-run severity filter. Colors and icons live in `SEV`
   (@devdigest/ui); labels in messages (prReview.severity). */
import type { Severity } from "@devdigest/shared";

// Type-only import on purpose: the client bundle can't import runtime values
// from @devdigest/shared (its `.js` ESM specifiers don't resolve in Next's
// webpack). `Record<Severity, …>` still fails to compile if the contract
// gains or loses a severity, so this can't drift silently.
const RANK: Record<Severity, number> = { CRITICAL: 0, WARNING: 1, SUGGESTION: 2 };

/** Supported severities, most severe first (display + filter order). */
export const SEVERITIES: readonly Severity[] = (Object.keys(RANK) as Severity[]).sort(
  (first, second) => RANK[first] - RANK[second],
);

/** Number of findings per severity; severities with no findings are 0. */
export function countBySeverity(findings: readonly { severity: Severity }[]): Record<Severity, number> {
  const counts: Record<Severity, number> = { CRITICAL: 0, WARNING: 0, SUGGESTION: 0 };

  for (const finding of findings) {
    if (finding.severity in counts) counts[finding.severity] += 1;
  }

  return counts;
}

/** A copy sorted most severe first (stable within a severity). */
export function sortBySeverity<TFinding extends { severity: Severity }>(findings: readonly TFinding[]): TFinding[] {
  return [...findings].sort((first, second) => RANK[first.severity] - RANK[second.severity]);
}
