import type { ReviewRecord, SmartDiff, SmartDiffFile, SmartDiffRole } from '@devdigest/shared';
import { FALLBACK_ROLE, ROLE_DISPLAY_ORDER, ROLE_RULES } from './constants.js';

/**
 * Smart Diff rules (pure — no I/O, no clock, no regex).
 *
 * Paths are author-controlled, so the matcher uses only `startsWith`,
 * `endsWith` and `indexOf` on the `*`-split parts of a pattern: linear in the
 * path length, no backtracking.
 */

/** Does one pattern (semantics in `constants.ts`) match the path? */
function matchesPattern(path: string, pattern: string): boolean {
  const lastSlash = path.lastIndexOf('/');
  if (pattern.startsWith('**/') && pattern.endsWith('/**') && pattern.length > 6) {
    const dir = pattern.slice(3, -3);
    // Whole directory segments only: the last segment is the basename.
    return path.split('/').slice(0, -1).includes(dir);
  }
  if (pattern.endsWith('/**')) {
    return path.startsWith(pattern.slice(0, -2));
  }
  if (pattern.includes('/')) return false;
  return globMatchesBasename(path.slice(lastSlash + 1), pattern);
}

/** `*`-only glob over one basename, without regex. */
function globMatchesBasename(basename: string, pattern: string): boolean {
  const parts = pattern.split('*');
  if (parts.length === 1) return basename === pattern;
  const first = parts[0]!;
  const last = parts[parts.length - 1]!;
  if (basename.length < first.length + last.length) return false;
  if (!basename.startsWith(first) || !basename.endsWith(last)) return false;
  let cursor = first.length;
  const end = basename.length - last.length;
  for (const part of parts.slice(1, -1)) {
    const at = basename.indexOf(part, cursor);
    if (at < 0 || at + part.length > end) return false;
    cursor = at + part.length;
  }
  return true;
}

/** The role of a changed file: the first rule in `ROLE_RULES` that matches, else core. */
export function classifyFile(path: string): SmartDiffRole {
  for (const rule of ROLE_RULES) {
    if (rule.patterns.some((p) => matchesPattern(path, p))) return rule.role;
  }
  return FALLBACK_ROLE;
}

/**
 * Each agent's latest `review`-kind review. Input is newest-first (as
 * `ReviewRepository.reviewsForPull` returns it); the key is `agent_id ?? 'none'`.
 *
 * Same rule as `pulls/domain.ts` `pickLatestReviewPerAgent` and the client's
 * `latestFindingsPerAgent`; it is copied here because `domain-is-pure` forbids
 * importing another module. Change all three together.
 */
export function latestReviewPerAgent(reviews: ReviewRecord[]): ReviewRecord[] {
  const seen = new Set<string>();
  const latest: ReviewRecord[] = [];
  for (const r of reviews) {
    if (r.kind !== 'review') continue;
    const key = r.agent_id ?? 'none';
    if (seen.has(key)) continue;
    seen.add(key);
    latest.push(r);
  }
  return latest;
}

/**
 * Group the PR's files by role: all five groups in display order (empty ones
 * included), files sorted by path (plain `<`, deterministic), `finding_lines` =
 * unique ascending `start_line` of the findings on that path. A finding for a
 * path that is not in `files` is dropped.
 */
export function buildSmartDiff(
  files: { path: string; additions: number; deletions: number }[],
  findings: { file: string; start_line: number }[],
): SmartDiff {
  const linesByFile = new Map<string, Set<number>>();
  for (const f of findings) {
    const set = linesByFile.get(f.file) ?? new Set<number>();
    set.add(f.start_line);
    linesByFile.set(f.file, set);
  }
  const byRole: Record<SmartDiffRole, SmartDiffFile[]> = {
    core: [],
    tests: [],
    wiring: [],
    docs: [],
    boilerplate: [],
  };
  let totalLines = 0;
  for (const f of files) {
    totalLines += f.additions + f.deletions;
    byRole[classifyFile(f.path)].push({
      path: f.path,
      additions: f.additions,
      deletions: f.deletions,
      finding_lines: [...(linesByFile.get(f.path) ?? [])].sort((a, b) => a - b),
    });
  }
  return {
    groups: ROLE_DISPLAY_ORDER.map((role) => ({
      role,
      files: byRole[role].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
    })),
    split_suggestion: { too_big: false, total_lines: totalLines, proposed_splits: [] },
  };
}
