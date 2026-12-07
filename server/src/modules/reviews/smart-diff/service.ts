import type { SmartDiff } from '@devdigest/shared';
import { classifyFile } from './classifier.js';

/** Fixed display order for role groups. */
const ROLE_ORDER = ['core', 'tests', 'wiring', 'docs', 'boilerplate'] as const;

/** Minimal file shape consumed by buildSmartDiff. */
export interface PrFileInput {
  path: string;
  additions: number;
  deletions: number;
}

/** Minimal finding shape consumed by buildSmartDiff. */
export interface FindingInput {
  file: string;
  start_line: number;
}

/**
 * buildSmartDiff — computes the SmartDiff payload for a pull request.
 *
 * Steps:
 *  1. Build a map of filePath → start_line[] from the latest review's findings.
 *  2. Classify each file with classifyFile.
 *  3. Bucket into the five roles.
 *  4. Emit groups only for non-empty buckets in fixed order.
 *  5. Build split_suggestion (too_big always false per plan non-goals).
 *
 * Data is supplied by the caller (route handler) rather than fetched here,
 * so this function stays a pure data transformer (no I/O).
 */
export function buildSmartDiff(
  prFiles: PrFileInput[],
  latestFindings: FindingInput[],
): SmartDiff {
  // 1. Build filePath → start_line[] map
  const findingLinesMap = new Map<string, number[]>();
  for (const finding of latestFindings) {
    const lines = findingLinesMap.get(finding.file) ?? [];
    lines.push(finding.start_line);
    findingLinesMap.set(finding.file, lines);
  }

  // 2 & 3. Classify each file and bucket by role
  const buckets = new Map<string, typeof prFiles>(
    ROLE_ORDER.map((r) => [r, []]),
  );

  let totalLines = 0;
  for (const f of prFiles) {
    const role = classifyFile(f.path);
    buckets.get(role)!.push(f);
    totalLines += f.additions + f.deletions;
  }

  // 4. Emit groups in fixed order, omitting empty ones
  const groups = ROLE_ORDER
    .filter((role) => (buckets.get(role)?.length ?? 0) > 0)
    .map((role) => ({
      role,
      files: buckets.get(role)!.map((f) => ({
        path: f.path,
        pseudocode_summary: null,
        additions: f.additions,
        deletions: f.deletions,
        finding_lines: findingLinesMap.get(f.path) ?? [],
      })),
    }));

  // 5. split_suggestion — always too_big: false per plan non-goals
  return {
    groups,
    split_suggestion: {
      too_big: false,
      total_lines: totalLines,
      proposed_splits: [],
    },
  };
}
