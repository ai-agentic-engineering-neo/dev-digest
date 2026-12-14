import type { PrFindingSummary, PrStatus } from '@devdigest/shared';
import type { FindingRow } from '../../db/rows.js';

/**
 * PR-list rollup helpers (pure — no DB / `this`, so they unit-test cleanly).
 *
 * The Pull Requests list shows, per PR: the latest review's SCORE, a FINDINGS
 * severity breakdown, a review STATUS, and the latest review round's COST
 * (`calculateLatestRoundCost`). The DB `status` column holds
 * GitHub's merge state (open/merged/closed); the review status
 * (needs_review / reviewed / stale) is DERIVED here for OPEN PRs from the
 * commit a review last ran against (`lastReviewedSha`) vs the PR head, plus age.
 */

/** Open PRs whose current head was reviewed but untouched this long read "stale". */
export const STALE_DAYS = 7;

export interface SeverityCounts {
  critical: number;
  warning: number;
  suggestion: number;
}

/** Tally finding severities (CRITICAL / WARNING / SUGGESTION) for one review. */
export function rollupSeverities(rows: { severity: string }[]): SeverityCounts {
  const counts: SeverityCounts = { critical: 0, warning: 0, suggestion: 0 };
  for (const row of rows) {
    if (row.severity === 'CRITICAL') counts.critical += 1;
    else if (row.severity === 'WARNING') counts.warning += 1;
    else if (row.severity === 'SUGGESTION') counts.suggestion += 1;
  }
  return counts;
}

/**
 * Review-freshness status for the PR list. Merged/closed PRs keep their GitHub
 * merge state; open PRs map to:
 *  - `needs_review` — never reviewed, OR head moved since the last review
 *  - `stale`        — current head was reviewed but the PR is older than STALE_DAYS
 *  - `reviewed`     — current head reviewed and recent
 */
export function deriveReviewStatus(args: {
  /** DB `status` column = GitHub merge state (open/merged/closed). */
  ghStatus: string;
  lastReviewedSha: string | null;
  headSha: string;
  updatedAt: Date | null;
  now: number;
  staleDays?: number;
}): PrStatus {
  const { ghStatus, lastReviewedSha, headSha, updatedAt, now } = args;
  if (ghStatus === 'merged' || ghStatus === 'closed') return ghStatus as PrStatus;
  if (!lastReviewedSha || lastReviewedSha !== headSha) return 'needs_review';
  const staleMs = (args.staleDays ?? STALE_DAYS) * 86_400_000;
  if (updatedAt && now - updatedAt.getTime() > staleMs) return 'stale';
  return 'reviewed';
}

/** One `done` agent run's cost, as the PR-list COST rollup consumes it. */
export interface DoneRunCost {
  agentId: string | null;
  costUsd: number | null;
}

/**
 * PR-list COST: the latest review round = the newest `done` run per agent,
 * summed. Runs with an unknown cost are skipped; null when no run in the round
 * has a known cost (the UI shows "—", never "$0.00"). Runs whose agent was
 * deleted (agent_id null) are grouped as one "agent".
 *
 * `runs` must be ONE PR's done runs, newest first.
 */
export function calculateLatestRoundCost(runs: DoneRunCost[]): number | null {
  const countedAgents = new Set<string | null>();
  let total: number | null = null;

  for (const run of runs) {
    // Newest first → the first run seen per agent is its latest; skip re-runs.
    if (countedAgents.has(run.agentId)) continue;
    countedAgents.add(run.agentId);

    if (run.costUsd != null) total = (total ?? 0) + run.costUsd;
  }

  return total;
}

/** One `kind='review'` review row, as the PR-list FINDINGS rollup consumes it. */
export interface ReviewRoundRow {
  id: string;
  prId: string;
  agentId: string | null;
}

/**
 * PR-list FINDINGS: the latest review round = the newest review per (PR,
 * agent) — the same round `calculateLatestRoundCost` sums. Returns the ids of
 * those reviews; their findings make up the column + popover. Reviews whose
 * agent was deleted (agent_id null) are grouped as one "agent" per PR.
 *
 * `reviews` must be newest first (any mix of PRs).
 */
export function pickLatestRoundReviewIds(reviews: ReviewRoundRow[]): string[] {
  const seenKeys = new Set<string>();
  const latestReviewIds: string[] = [];

  for (const review of reviews) {
    // Newest first → the first review seen per (PR, agent) is its latest.
    const key = `${review.prId}:${review.agentId ?? ''}`;
    if (seenKeys.has(key)) continue;

    seenKeys.add(key);
    latestReviewIds.push(review.id);
  }

  return latestReviewIds;
}

/** A `findings` row → the slice the PR list's FINDINGS popover shows. */
export function mapFindingToSummary(row: FindingRow): PrFindingSummary {
  return {
    id: row.id,
    severity: row.severity as PrFindingSummary['severity'],
    category: row.category as PrFindingSummary['category'],
    title: row.title,
    file: row.file,
    start_line: row.startLine,
    end_line: row.endLine,
    rationale: row.rationale,
    confidence: row.confidence,
  };
}
