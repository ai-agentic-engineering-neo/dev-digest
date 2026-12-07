import type { ApiFinding, ApiReview, ApiRunSummary } from './api-schemas.js';
import { DEFAULT_LIMIT, RATIONALE_MAX, SUMMARY_MAX } from './config.js';

export type Severity = 'CRITICAL' | 'WARNING' | 'SUGGESTION';

export interface CompactFinding {
  severity: Severity;
  category: string;
  title: string;
  file: string;
  start_line: number;
  end_line: number;
  rationale: string;
  confidence: number;
}

export interface Verdict {
  decision: 'approve' | 'comment' | 'request_changes' | null;
  score: number | null;
  blockers: number | null;
  summary: string | null;
}

export interface RunResult {
  repo: string;
  pr: number;
  agent: string | null;
  run_id: string | null;
  status: 'done' | 'running';
  verdict: Verdict | null;
  counts: Record<Severity, number>;
  total_findings: number;
  findings: CompactFinding[];
  truncated: boolean;
  next_step: string | null;
}

const RANK: Record<Severity, number> = { CRITICAL: 0, WARNING: 1, SUGGESTION: 2 };

export function severityRank(s: Severity): number {
  return RANK[s];
}

export function truncateText(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

export function countBySeverity(findings: readonly ApiFinding[]): Record<Severity, number> {
  const counts: Record<Severity, number> = { CRITICAL: 0, WARNING: 0, SUGGESTION: 0 };
  for (const f of findings) counts[f.severity] += 1;
  return counts;
}

export interface CompactOptions {
  severityMin?: Severity;
  limit?: number;
}

/** Filter by severity_min, sort (severity, confidence desc, file, line), cut to limit. */
export function compactFindings(
  findings: readonly ApiFinding[],
  opts: CompactOptions = {},
): { items: CompactFinding[]; truncated: boolean } {
  const min = RANK[opts.severityMin ?? 'SUGGESTION'];
  const limit = opts.limit ?? DEFAULT_LIMIT;
  const sorted = findings
    .filter((f) => RANK[f.severity] <= min)
    .sort(
      (a, b) =>
        RANK[a.severity] - RANK[b.severity] ||
        b.confidence - a.confidence ||
        a.file.localeCompare(b.file) ||
        a.start_line - b.start_line,
    );
  const items = sorted.slice(0, limit).map((f) => ({
    severity: f.severity,
    category: f.category,
    title: f.title,
    file: f.file,
    start_line: f.start_line,
    end_line: f.end_line,
    rationale: truncateText(f.rationale, RATIONALE_MAX),
    confidence: f.confidence,
  }));
  return { items, truncated: sorted.length > items.length };
}

const DECISIONS = new Set(['approve', 'comment', 'request_changes']);

export interface BuildContext {
  repo: string;
  pr: number;
  agent?: string | null;
  runId?: string | null;
  severityMin?: Severity;
  limit?: number;
}

/**
 * The single builder behind run_agent_on_pr and get_findings.
 * review = the kind 'review' row of the run (null if deleted); run = its RunSummary (null if unknown,
 * e.g. a seeded review without a run). score comes from the review, blockers from the run: no recomputing.
 */
export function buildRunResult(
  review: ApiReview | null,
  run: ApiRunSummary | null,
  ctx: BuildContext,
): RunResult {
  const base = {
    repo: ctx.repo,
    pr: ctx.pr,
    agent: review?.agent_name ?? run?.agent_name ?? ctx.agent ?? null,
    run_id: run?.run_id ?? review?.run_id ?? ctx.runId ?? null,
    status: 'done' as const,
  };

  if (!review) {
    return {
      ...base,
      verdict: null,
      counts: { CRITICAL: 0, WARNING: 0, SUGGESTION: 0 },
      total_findings: 0,
      findings: [],
      truncated: false,
      next_step:
        'The review of this run was deleted in DevDigest; run run_agent_on_pr again.',
    };
  }

  const { items, truncated } = compactFindings(review.findings, {
    ...(ctx.severityMin ? { severityMin: ctx.severityMin } : {}),
    ...(ctx.limit !== undefined ? { limit: ctx.limit } : {}),
  });
  const decision = review.verdict && DECISIONS.has(review.verdict) ? review.verdict : null;

  return {
    ...base,
    verdict: {
      decision: decision as Verdict['decision'],
      score: review.score,
      blockers: run?.blockers ?? null,
      summary: review.summary ? truncateText(review.summary, SUMMARY_MAX) : null,
    },
    counts: countBySeverity(review.findings),
    total_findings: review.findings.length,
    findings: items,
    truncated,
    next_step: truncated
      ? 'Use get_findings with severity_min or a larger limit to see more findings.'
      : null,
  };
}

export function runningResult(ctx: BuildContext & { runId: string }): RunResult {
  return {
    repo: ctx.repo,
    pr: ctx.pr,
    agent: ctx.agent ?? null,
    run_id: ctx.runId,
    status: 'running',
    verdict: null,
    counts: { CRITICAL: 0, WARNING: 0, SUGGESTION: 0 },
    total_findings: 0,
    findings: [],
    truncated: false,
    next_step: `Run ${ctx.runId} is still running; call get_findings with run_id=${ctx.runId} in 30-60 s.`,
  };
}
