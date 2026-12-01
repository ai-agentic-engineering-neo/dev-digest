import type { SeverityCounts } from './status.js';

/** How much one open finding of each severity adds to the risk. */
const WEIGHTS: SeverityCounts = { critical: 5, warning: 20, suggestion: 1 };

/**
 * Risk score (0–100) for the Pull Requests list: open findings weighted by
 * severity, relative to the size of the change.
 */
export function prRiskScore(counts: SeverityCounts, additions: number, deletions: number): number {
  const weighted =
    counts.critical * WEIGHTS.critical +
    counts.warning * WEIGHTS.warning +
    counts.suggestion * WEIGHTS.suggestion;
  const churn = additions + deletions;
  const density = weighted / churn;
  return Math.round(density * 1000);
}

/** Label shown next to the score. */
export function riskLabel(score: number): 'low' | 'medium' | 'high' {
  if (score > 70) return 'high';
  if (score > 30) return 'medium';
  return 'low';
}
