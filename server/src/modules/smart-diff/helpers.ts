import type { PrFile, SmartDiff, SmartDiffFile, SmartDiffRole } from '@devdigest/shared';
import { DEFAULT_ROLE, ROLE_ORDER, ROLE_RULES } from './constants.js';
import type { FindingAnchor } from './types.js';

/** Role of a changed file: the first rule in `ROLE_RULES` whose pattern matches, else `core`. */
export function classifyFile(path: string): SmartDiffRole {
  const p = path.replace(/\\/g, '/').replace(/^(\.\/|\/)+/, '');
  for (const rule of ROLE_RULES) {
    if (rule.patterns.some((re) => re.test(p))) return rule.role;
  }
  return DEFAULT_ROLE;
}

/**
 * Group a PR's files by role (fixed order, empty groups included, GitHub order
 * inside a group) and attach the start lines of each file's non-dismissed findings.
 */
export function buildSmartDiff(
  files: readonly Pick<PrFile, 'path' | 'additions' | 'deletions'>[],
  findings: readonly FindingAnchor[],
): SmartDiff {
  const linesByPath = new Map<string, Set<number>>();
  for (const f of findings.filter((x) => !x.dismissed)) {
    const set = linesByPath.get(f.file) ?? new Set<number>();
    set.add(f.start_line);
    linesByPath.set(f.file, set);
  }

  const byRole = new Map<SmartDiffRole, SmartDiffFile[]>(ROLE_ORDER.map((role) => [role, []]));
  let totalLines = 0;
  for (const file of files) {
    totalLines += file.additions + file.deletions;
    byRole.get(classifyFile(file.path))!.push({
      path: file.path,
      additions: file.additions,
      deletions: file.deletions,
      finding_lines: [...(linesByPath.get(file.path) ?? [])].sort((a, b) => a - b),
    });
  }

  return {
    groups: ROLE_ORDER.map((role) => ({ role, files: byRole.get(role) ?? [] })),
    split_suggestion: { too_big: false, total_lines: totalLines, proposed_splits: [] },
  };
}
