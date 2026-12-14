/**
 * Pure helpers for the multi-agent read side (side-effect free: no DB, no
 * network, no clock — `now` is always an argument).
 */
import { groupFindings } from '@devdigest/shared';
import type {
  AgentColumn,
  AgentEstimate,
  AgentRunStatus,
  Conflict,
  ConflictTake,
  FindingGroup,
  GroupableFinding,
  MultiAgentRunStatus,
  Severity,
} from '@devdigest/shared';
import type { AgentRunRow, FindingRow, MultiAgentRunAgentRow, ReviewRow } from '../../db/rows.js';
import { findingRowToDto } from './helpers.js';

const SEVERITY_RANK: Record<Severity, number> = { CRITICAL: 3, WARNING: 2, SUGGESTION: 1 };

/** Number of recent done runs an estimate is based on. */
export const ESTIMATE_SAMPLE = 10;

const IN_FLIGHT = new Set(['queued', 'running']);

/**
 * Status of a multi-agent run from its agent runs' statuses: running while any
 * is queued/running; done when all are done; failed when all failed; cancelled
 * when none is done and one was cancelled; otherwise partial.
 */
export function deriveGroupStatus(statuses: (string | null)[]): MultiAgentRunStatus {
  if (statuses.some((s) => s !== null && IN_FLIGHT.has(s))) return 'running';
  if (statuses.length > 0 && statuses.every((s) => s === 'done')) return 'done';
  if (statuses.some((s) => s === 'done')) return 'partial';
  if (statuses.some((s) => s === 'cancelled')) return 'cancelled';
  return 'failed';
}

function asRunStatus(status: string | null | undefined): AgentRunStatus {
  return status === 'queued' || status === 'running' || status === 'done' || status === 'cancelled'
    ? status
    : 'failed';
}

/** One column from a link row, its agent run and the review that run produced. */
export function buildColumn(
  link: MultiAgentRunAgentRow,
  run: AgentRunRow | null,
  review: { review: ReviewRow; findings: FindingRow[] } | undefined,
): AgentColumn {
  return {
    run_id: link.agentRunId,
    agent_id: link.agentId,
    agent_name: link.agentName,
    provider: run?.provider ?? null,
    model: run?.model ?? null,
    status: asRunStatus(run?.status),
    error: run?.error ?? null,
    verdict: review?.review.verdict ?? null,
    score: review?.review.score ?? run?.score ?? null,
    summary: review?.review.summary ?? null,
    duration_ms: run?.durationMs ?? null,
    cost_usd: run?.costUsd ?? null,
    started_at: run?.startedAt?.toISOString() ?? null,
    finished_at: run?.finishedAt?.toISOString() ?? null,
    findings: (review?.findings ?? []).map(findingRowToDto),
  };
}

/**
 * Total duration (run start → last agent's end, or → now while any agent is
 * unfinished) and total cost (sum of known costs; null when none is known).
 */
export function totals(
  ranAt: Date,
  columns: AgentColumn[],
  now: Date,
): { total_duration_ms: number; total_cost_usd: number | null } {
  const unfinished = columns.some((c) => c.status === 'queued' || c.status === 'running');
  let end = ranAt.getTime();
  if (unfinished) end = now.getTime();
  else for (const c of columns) if (c.finished_at) end = Math.max(end, Date.parse(c.finished_at));
  const costs = columns.map((c) => c.cost_usd).filter((c): c is number => c !== null);
  return {
    total_duration_ms: Math.max(0, Math.round(end - ranAt.getTime())),
    total_cost_usd: costs.length > 0 ? costs.reduce((a, b) => a + b, 0) : null,
  };
}

/** Every finding of every column, tagged with its author and selection position. */
export function toGroupable(columns: AgentColumn[]): GroupableFinding[] {
  return columns.flatMap((c, order) =>
    c.findings.map((f) => ({
      id: f.id,
      run_id: c.run_id,
      agent_id: c.agent_id,
      agent_name: c.agent_name,
      agent_order: order,
      file: f.file,
      start_line: f.start_line,
      end_line: f.end_line,
      category: f.category,
      title: f.title,
      severity: f.severity,
      confidence: f.confidence,
      rationale: f.rationale,
      suggestion: f.suggestion ?? null,
    })),
  );
}

/** Group the columns' findings (pure; no storage). */
export function groupColumns(columns: AgentColumn[]) {
  return groupFindings(toGroupable(columns));
}

/** Duplicates folded into groups: every member beyond the first. */
export function duplicatesGrouped(groups: FindingGroup[]): number {
  return groups.reduce((n, g) => n + g.members.length - 1, 0);
}

function missingTake(status: AgentRunStatus): ConflictTake['verdict'] {
  if (status === 'done') return 'ignored';
  if (status === 'queued' || status === 'running') return 'pending';
  return 'did_not_run';
}

/**
 * One location per finding group and per ungrouped finding, with one take per
 * agent of the run (an agent with several findings there takes its highest
 * severity). Ordered by severity, file, line, key.
 */
export function buildLocations(
  groups: FindingGroup[],
  singles: GroupableFinding[],
  columns: AgentColumn[],
): Conflict[] {
  type Loc = {
    key: string;
    file: string;
    line: number;
    title: string;
    severity: Severity;
    flags: { run_id: string; severity: Severity; title: string }[];
  };
  const locs: Loc[] = [
    ...groups.map((g) => ({
      key: g.key,
      file: g.file,
      line: g.start_line,
      title: g.title,
      severity: g.severity,
      flags: g.members.map((m) => ({ run_id: m.run_id, severity: m.severity, title: m.title })),
    })),
    ...singles.map((f) => ({
      key: `s:${f.id}`,
      file: f.file,
      line: f.start_line,
      title: f.title,
      severity: f.severity,
      flags: [{ run_id: f.run_id, severity: f.severity, title: f.title }],
    })),
  ];
  locs.sort(
    (a, b) =>
      SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
      (a.file < b.file ? -1 : a.file > b.file ? 1 : 0) ||
      a.line - b.line ||
      (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
  );

  return locs.map((loc) => {
    const takes: ConflictTake[] = columns.map((c) => {
      const mine = loc.flags.filter((f) => f.run_id === c.run_id);
      if (mine.length === 0) {
        return { run_id: c.run_id, agent_id: c.agent_id, persona: c.agent_name, verdict: missingTake(c.status), note: '' };
      }
      const top = mine.reduce((a, b) => (SEVERITY_RANK[b.severity] > SEVERITY_RANK[a.severity] ? b : a));
      return { run_id: c.run_id, agent_id: c.agent_id, persona: c.agent_name, verdict: top.severity, note: top.title };
    });
    return {
      key: loc.key,
      file: loc.file,
      line: loc.line,
      title: loc.title,
      conflict: isConflict(takes),
      takes,
    };
  });
}

/** Conflict: flagged by some done agent and missed by another done agent, or flagged with different severities. */
export function isConflict(takes: ConflictTake[]): boolean {
  const flagged = takes.filter((t) => t.verdict !== 'ignored' && t.verdict !== 'did_not_run' && t.verdict !== 'pending');
  const missed = takes.filter((t) => t.verdict === 'ignored');
  const severities = new Set(flagged.map((t) => t.verdict));
  return (flagged.length > 0 && missed.length > 0) || severities.size > 1;
}

/** Median of the values; null for an empty list. */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Estimate from an agent's recent done runs; null costs are ignored. */
export function toEstimate(
  agentId: string,
  runs: { durationMs: number | null; costUsd: number | null }[],
): AgentEstimate {
  const durations = runs.map((r) => r.durationMs).filter((v): v is number => v !== null);
  const costs = runs.map((r) => r.costUsd).filter((v): v is number => v !== null);
  return {
    agent_id: agentId,
    duration_ms: median(durations),
    cost_usd: median(costs),
    sample_size: runs.length,
  };
}
