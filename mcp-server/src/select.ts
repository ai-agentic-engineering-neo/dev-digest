/** Pure selection and formatting rules for tool results. No I/O, no clock. */
import { Severity, type FindingRecord, type ReviewRecord } from '@devdigest/shared';
import { MAX_TEXT_CHARS, MAX_TITLE_CHARS } from './constants';
import { cap } from './errors';
import type { CompactFinding, Counts, ReviewSummary } from './schemas';

/** CRITICAL → 0, WARNING → 1, SUGGESTION → 2 (the contract's enum order). */
export const SEVERITY_RANK: Record<Severity, number> = Object.fromEntries(
  Severity.options.map((s, i) => [s, i]),
) as Record<Severity, number>;

/** Drops ids, confidence, trifecta and evidence fields; caps long text. */
export function compactFinding(f: FindingRecord): CompactFinding {
  const out: CompactFinding = {
    severity: f.severity,
    category: f.category,
    title: cap(f.title, MAX_TITLE_CHARS),
    file: f.file,
    start_line: f.start_line,
    end_line: f.end_line,
    rationale: cap(f.rationale, MAX_TEXT_CHARS),
  };
  if (f.suggestion != null) out.suggestion = cap(f.suggestion, MAX_TEXT_CHARS);
  return out;
}

export function zeroCounts(): Counts {
  return { CRITICAL: 0, WARNING: 0, SUGGESTION: 0 };
}

export interface PageOptions {
  severity?: Severity;
  limit: number;
  offset: number;
}

/**
 * One review → its compact summary. Dismissed findings are left out; counts
 * are over the non-dismissed findings before the severity filter; findings are
 * sorted by severity, file, line, then paged.
 */
export function summarizeReview(r: ReviewRecord, { severity, limit, offset }: PageOptions): ReviewSummary {
  const live = r.findings.filter((f) => f.dismissed_at === null);
  const counts = zeroCounts();
  for (const f of live) counts[f.severity] += 1;
  const sorted = live
    .filter((f) => severity === undefined || f.severity === severity)
    .sort(
      (a, b) =>
        SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
        a.file.localeCompare(b.file) ||
        a.start_line - b.start_line,
    );
  const total = sorted.length;
  return {
    run_id: r.run_id,
    agent: r.agent_name ?? r.agent_id ?? 'unknown agent',
    verdict: r.verdict,
    score: r.score,
    counts,
    findings: sorted.slice(offset, offset + limit).map(compactFinding),
    total,
    next_offset: offset + limit < total ? offset + limit : null,
  };
}

/**
 * Each agent's newest `kind: 'review'` (reviews without an agent share one
 * key), sorted by agent name. Twin of `pickLatestReviewPerAgent` in
 * `server/src/modules/pulls/domain.ts` — keep the two rules in step.
 */
export function latestReviewPerAgent(reviews: readonly ReviewRecord[]): ReviewRecord[] {
  const latest = new Map<string, ReviewRecord>();
  for (const r of reviews) {
    if (r.kind !== 'review') continue;
    const key = r.agent_id ?? 'none';
    const seen = latest.get(key);
    if (!seen || r.created_at > seen.created_at) latest.set(key, r);
  }
  return [...latest.values()].sort((a, b) => agentLabel(a).localeCompare(agentLabel(b)));
}

/** run_id → that review; agentId → that agent's latest review; else the latest of each agent. */
export function pickReviews(
  reviews: readonly ReviewRecord[],
  { runId, agentId }: { runId?: string; agentId?: string },
): ReviewRecord[] {
  if (runId) return reviews.filter((r) => r.run_id === runId);
  if (agentId) return latestReviewPerAgent(reviews.filter((r) => r.agent_id === agentId));
  return latestReviewPerAgent(reviews);
}

function agentLabel(r: ReviewRecord): string {
  return r.agent_name ?? r.agent_id ?? '';
}

export function countsText(c: Counts): string {
  return `${c.CRITICAL} CRITICAL, ${c.WARNING} WARNING, ${c.SUGGESTION} SUGGESTION`;
}

/** e.g. `Security Reviewer on acme/api#3: request_changes, score 62 — 1 CRITICAL, 2 WARNING, 0 SUGGESTION.` */
export function reviewLine(s: ReviewSummary, repo: string, pr: number): string {
  const verdict = s.verdict ?? 'no verdict';
  const score = s.score === null ? 'no score' : `score ${s.score}`;
  return `${s.agent} on ${repo}#${pr}: ${verdict}, ${score} — ${countsText(s.counts)}.`;
}

/** "showing N of total" plus the paging hint when more findings remain. */
export function pageText(s: ReviewSummary): string {
  const more = s.next_offset === null ? '' : ` Next: call again with offset ${s.next_offset} for more.`;
  return `Showing ${s.findings.length} of ${s.total} findings.${more}`;
}
