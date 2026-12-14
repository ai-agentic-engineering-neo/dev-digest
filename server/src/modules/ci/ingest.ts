import { CiResultArtifact } from '@devdigest/shared';
import type { ArtifactFileResult, CiFailOn, CiRunStatus, WorkflowRunMeta } from '@devdigest/shared';

/** A fork-PR run (skipped by the job guard) or a cancelled run is never recorded. */
export function shouldSkipRun(run: Pick<WorkflowRunMeta, 'conclusion'>): boolean {
  return run.conclusion === 'skipped' || run.conclusion === 'cancelled';
}

export type ParsedArtifact =
  | { ok: true; artifact: CiResultArtifact }
  | { ok: false; reason: string };

/** Validate the untrusted artifact: status, JSON, schema, then agent name. */
export function parseArtifact(result: ArtifactFileResult, expectedAgent: string | null): ParsedArtifact {
  if (result.status !== 'ok') {
    const reasons = {
      missing: 'Result artifact is missing',
      too_large: 'Result artifact is larger than 64 KB',
      not_text: 'Result artifact is not text',
    };
    return { ok: false, reason: reasons[result.status] };
  }
  let json: unknown;
  try {
    json = JSON.parse(result.content);
  } catch {
    return { ok: false, reason: 'Result artifact is not valid JSON' };
  }
  const parsed = CiResultArtifact.safeParse(json);
  if (!parsed.success) return { ok: false, reason: 'Result artifact does not match the expected shape' };
  if (expectedAgent === null || parsed.data.agent !== expectedAgent) {
    return { ok: false, reason: 'Result artifact belongs to a different agent' };
  }
  return { ok: true, artifact: parsed.data };
}

/** Maps a GitHub run (+ its parsed artifact) to our status. */
export function mapRunStatus(
  run: Pick<WorkflowRunMeta, 'status' | 'conclusion'>,
  parsed: ParsedArtifact | null,
): CiRunStatus {
  if (run.status !== 'completed') return 'running';
  if (run.conclusion !== 'success') return 'failed';
  if (!parsed || !parsed.ok) return 'failed';
  return parsed.artifact.findings_count === 0 ? 'no_findings' : 'succeeded';
}

export interface SeverityCounts {
  critical: number;
  warning: number;
  suggestion: number;
}

/** Same semantics as reviewer-core `countBlockers` (rank >= gate minimum). */
export function blockersFromCounts(counts: SeverityCounts, failOn: CiFailOn): number {
  switch (failOn) {
    case 'never':
      return 0;
    case 'critical':
      return counts.critical;
    case 'warning':
      return counts.critical + counts.warning;
    case 'any':
      return counts.critical + counts.warning + counts.suggestion;
  }
}

export function toAgentRunStatus(status: CiRunStatus): 'failed' | 'done' {
  return status === 'failed' ? 'failed' : 'done';
}
