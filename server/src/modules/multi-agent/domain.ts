/**
 * Multi-agent review rules (pure): column status, totals, estimates.
 */
import type {
  AgentColumn,
  AgentColumnStatus,
  Conflict,
  ConflictTake,
  EstimateBasis,
  FindingRecord,
  Severity,
} from '@devdigest/shared';
import { ENDED_STATUSES, ESTIMATE_HISTORY_LIMIT, SEVERITY_RANK } from './constants.js';

/** One finished run, as an estimate sample (same fields as the repository's row). */
export interface EstimateRun {
  prId: string;
  status: string;
  source: 'local' | 'ci';
  model: string | null;
  durationMs: number;
  costUsd: number;
  ranAt: string;
}

/** Drop repeated ids, keeping first-seen order. */
export function distinctIds(ids: string[]): string[] {
  return [...new Set(ids)];
}

/**
 * A column's status. A missing run, or a `done` run whose review is gone, is
 * `deleted`; anything unknown counts as `failed`.
 */
export function columnStatus(
  run: { status: string | null } | undefined,
  hasReview: boolean,
): AgentColumnStatus {
  if (!run) return 'deleted';
  if (run.status === 'done') return hasReview ? 'done' : 'deleted';
  if (run.status === 'running' || run.status === 'failed' || run.status === 'cancelled') return run.status;
  return 'failed';
}

/** Sum of the known costs of `done` columns; null when none is known. Rounded to 10 decimals. */
export function totalCost(columns: Pick<AgentColumn, 'status' | 'cost_usd'>[]): number | null {
  const known = columns.flatMap((c) => (c.status === 'done' && c.cost_usd !== null ? [c.cost_usd] : []));
  if (known.length === 0) return null;
  return Number(known.reduce((a, b) => a + b, 0).toFixed(10));
}

/** Longest duration among ended columns; null when none ended with a known duration. */
export function totalDuration(columns: Pick<AgentColumn, 'status' | 'duration_ms'>[]): number | null {
  const known = columns.flatMap((c) =>
    (ENDED_STATUSES as readonly string[]).includes(c.status) && c.duration_ms !== null ? [c.duration_ms] : [],
  );
  return known.length === 0 ? null : Math.max(...known);
}

/** Median; the mean of the two middle values for an even count. Null when empty. */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[mid] as number) : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
}

/**
 * Expected duration and cost: the latest run on this PR, else the medians of
 * recent runs on any PR, else nothing. Only `done` local runs of the current
 * model with known values count.
 */
export function estimateFor(
  input: { thisPr: EstimateRun | null; recent: EstimateRun[] },
  current: { prId: string; model: string | null },
): { duration_ms: number | null; cost_usd: number | null; basis: EstimateBasis; sample: number } {
  const usable = (r: EstimateRun) =>
    r.status === 'done' &&
    r.source === 'local' &&
    r.model === current.model &&
    Number.isFinite(r.durationMs) &&
    Number.isFinite(r.costUsd);
  if (input.thisPr && usable(input.thisPr) && input.thisPr.prId === current.prId) {
    return { duration_ms: input.thisPr.durationMs, cost_usd: input.thisPr.costUsd, basis: 'this_pr', sample: 1 };
  }
  const recent = input.recent.filter(usable).slice(0, ESTIMATE_HISTORY_LIMIT);
  if (recent.length === 0) return { duration_ms: null, cost_usd: null, basis: 'none', sample: 0 };
  const duration = median(recent.map((r) => r.durationMs)) as number;
  const cost = median(recent.map((r) => r.costUsd)) as number;
  return {
    duration_ms: Math.round(duration),
    cost_usd: Number(cost.toFixed(10)),
    basis: 'history',
    sample: recent.length,
  };
}

// ---- location groups ("where agents disagree") -------------------------------

interface Range {
  file: string;
  start_line: number;
  end_line?: number;
}

/**
 * Same path and `max(a.start, b.start) <= min(a.end, b.end)`.
 * A copy of `overlaps` in `modules/eval/domain.ts` (a domain file cannot import
 * another module); `multi-agent-grouping.test.ts` guards that they agree.
 */
export function overlaps(a: Range, b: Range): boolean {
  if (a.file !== b.file) return false;
  const aEnd = a.end_line ?? a.start_line;
  const bEnd = b.end_line ?? b.start_line;
  return Math.max(a.start_line, b.start_line) <= Math.min(aEnd, bEnd);
}

interface Entry {
  finding: FindingRecord;
  column: number;
}

/** More severe first, then higher confidence, then earlier column. */
function compareEntries(a: Entry, b: Entry): number {
  return (
    SEVERITY_RANK[b.finding.severity] - SEVERITY_RANK[a.finding.severity] ||
    b.finding.confidence - a.finding.confidence ||
    a.column - b.column
  );
}

/**
 * Group the findings of `done` columns by location: same file and overlapping
 * line ranges, transitively. Each group has one take per column, in column
 * order. Pure and deterministic: no model, no clock.
 */
export function groupFindings(columns: AgentColumn[]): Conflict[] {
  const entries: Entry[] = [];
  columns.forEach((col, column) => {
    if (col.status !== 'done') return;
    for (const finding of col.findings) entries.push({ finding, column });
  });

  // Union-find over overlapping pairs.
  const parent = entries.map((_, i) => i);
  const find = (i: number): number => {
    let root = i;
    while (parent[root] !== root) root = parent[root] as number;
    while (parent[i] !== root) {
      const next = parent[i] as number;
      parent[i] = root;
      i = next;
    }
    return root;
  };
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      if (overlaps((entries[i] as Entry).finding, (entries[j] as Entry).finding)) {
        parent[find(i)] = find(j);
      }
    }
  }
  const buckets = new Map<number, Entry[]>();
  entries.forEach((e, i) => {
    const root = find(i);
    buckets.set(root, [...(buckets.get(root) ?? []), e]);
  });

  const groups: Conflict[] = [];
  for (const members of buckets.values()) {
    const ranked = [...members].sort(compareEntries);
    const top = (ranked[0] as Entry).finding;

    const takes: ConflictTake[] = columns.map((col, column) => {
      const base = { agent_id: col.agent_id, agent_name: col.agent_name };
      if (col.status !== 'done') {
        return { ...base, kind: col.status, severity: null, title: null, findings: [] };
      }
      const mine = ranked.filter((e) => e.column === column);
      if (mine.length === 0) return { ...base, kind: 'not_flagged', severity: null, title: null, findings: [] };
      const best = (mine[0] as Entry).finding;
      return {
        ...base,
        kind: 'flagged',
        severity: best.severity,
        title: best.title,
        findings: mine.map(({ finding }) => ({
          id: finding.id,
          title: finding.title,
          severity: finding.severity,
          dismissed: finding.dismissed_at != null,
        })),
      };
    });

    const flaggedSeverities = new Set<Severity>(
      takes.flatMap((t) => (t.kind === 'flagged' && t.severity ? [t.severity] : [])),
    );
    const conflict =
      columns.length > 1 && (takes.some((t) => t.kind === 'not_flagged') || flaggedSeverities.size > 1);

    groups.push({
      file: top.file,
      line: Math.min(...members.map((m) => m.finding.start_line)),
      title: top.title,
      severity: top.severity,
      conflict,
      takes,
    });
  }

  return groups.sort(
    (a, b) =>
      Number(b.conflict) - Number(a.conflict) ||
      SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
      (a.file < b.file ? -1 : a.file > b.file ? 1 : 0) ||
      a.line - b.line,
  );
}
