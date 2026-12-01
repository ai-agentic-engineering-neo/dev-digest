import type { SmartDiff, SmartDiffFile, SmartDiffRole } from '@devdigest/shared';
import { ROLE_RULES, SMART_DIFF_ROLE_ORDER } from './constants.js';

/**
 * Role of a changed file (D1). Deterministic path rules, never a model call
 * (R7): the first matching rule wins, anything else is `core`.
 */
export function classifyFile(path: string): SmartDiffRole {
  for (const rule of ROLE_RULES) {
    if (rule.patterns.some((p) => p.test(path))) return rule.role;
  }
  return 'core';
}

/** A changed file of the PR, in GitHub order. */
export interface SmartDiffInputFile {
  path: string;
  additions: number;
  deletions: number;
}

/** Where a counted finding points. */
export interface FindingLocation {
  file: string;
  startLine: number;
}

/**
 * One `kind = 'review'` review of the PR, joined to one of its findings.
 * A review without findings appears once with `file`/`startLine` = null, so it
 * still counts as its agent's latest review.
 */
export interface FindingLocationRow {
  reviewId: string;
  agentId: string | null;
  reviewCreatedAt: Date;
  file: string | null;
  startLine: number | null;
  dismissed: boolean;
}

/**
 * Rule L (D4): keep the latest review of each agent (a review without an agent
 * counts on its own) and return the locations of its non-dismissed findings.
 */
export function selectFindingLocations(rows: readonly FindingLocationRow[]): FindingLocation[] {
  const reviews = new Map<string, { agentKey: string; createdAt: number }>();
  for (const r of rows) {
    if (!reviews.has(r.reviewId)) {
      reviews.set(r.reviewId, { agentKey: r.agentId ?? `review:${r.reviewId}`, createdAt: r.reviewCreatedAt.getTime() });
    }
  }

  const newestFirst = [...reviews.entries()].sort(
    ([idA, a], [idB, b]) => b.createdAt - a.createdAt || (idA < idB ? 1 : idA > idB ? -1 : 0),
  );
  const latestByAgent = new Map<string, string>();
  for (const [reviewId, { agentKey }] of newestFirst) {
    if (!latestByAgent.has(agentKey)) latestByAgent.set(agentKey, reviewId);
  }
  const kept = new Set(latestByAgent.values());

  const out: FindingLocation[] = [];
  for (const r of rows) {
    if (!kept.has(r.reviewId) || r.dismissed || r.file === null || r.startLine === null) continue;
    out.push({ file: r.file, startLine: r.startLine });
  }
  return out;
}

/**
 * Smart Diff for a PR (D3): non-empty groups in role order, files in input
 * order inside a group, sorted unique `finding_lines` per exact path. Findings
 * for files outside the PR are ignored. No pseudocode summaries, no splits.
 */
export function buildSmartDiff(
  files: readonly SmartDiffInputFile[],
  findings: readonly FindingLocation[],
): SmartDiff {
  const linesByPath = new Map<string, Set<number>>();
  for (const f of findings) {
    const lines = linesByPath.get(f.file) ?? new Set<number>();
    lines.add(f.startLine);
    linesByPath.set(f.file, lines);
  }

  const byRole = new Map<SmartDiffRole, SmartDiffFile[]>();
  let totalLines = 0;
  for (const file of files) {
    totalLines += file.additions + file.deletions;
    const role = classifyFile(file.path);
    const group = byRole.get(role) ?? [];
    group.push({
      path: file.path,
      additions: file.additions,
      deletions: file.deletions,
      finding_lines: [...(linesByPath.get(file.path) ?? [])].sort((a, b) => a - b),
    });
    byRole.set(role, group);
  }

  return {
    groups: SMART_DIFF_ROLE_ORDER.flatMap((role) => {
      const group = byRole.get(role);
      return group ? [{ role, files: group }] : [];
    }),
    split_suggestion: { too_big: false, total_lines: totalLines, proposed_splits: [] },
  };
}
