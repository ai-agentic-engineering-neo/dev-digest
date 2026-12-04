import type { SmartDiff, SmartDiffFile, SmartDiffGroup, SmartDiffRole } from '@devdigest/shared';
import {
  BOILERPLATE_BASENAMES,
  BOILERPLATE_DIRS,
  DISPLAY_ORDER,
  DOCS_BASENAME_PREFIXES,
  DOCS_DIRS,
  MAX_PATH_CHARS,
  TEST_DIRS,
  TEST_SUFFIXES,
  WIRING_BASENAMES,
  WIRING_DIRS,
} from './constants.js';

/**
 * Smart Diff classifier — pure and deterministic. First match wins, in the
 * order boilerplate → tests → wiring → docs → core. Display order is
 * core → tests → wiring → docs → boilerplate.
 */

export interface SmartDiffInputFile {
  path: string;
  additions: number;
  deletions: number;
}

export interface BuildSmartDiffOptions {
  /** Revision the files belong to; null/absent = unproven. */
  headSha?: string | null;
  /** path → ascending distinct start lines of open findings. Missing path = none. */
  findingLines?: ReadonlyMap<string, readonly number[]>;
}

/** Forward slashes, no leading `./`, capped at MAX_PATH_CHARS. */
export function normalizePath(path: string): string {
  let p = path.slice(0, MAX_PATH_CHARS).split('\\').join('/');
  while (p.startsWith('./')) p = p.slice(2);
  return p;
}

function hasDir(dirs: readonly string[], set: ReadonlySet<string>): boolean {
  return dirs.some((d) => set.has(d));
}

function endsWithAny(s: string, suffixes: readonly string[]): boolean {
  return suffixes.some((x) => s.endsWith(x));
}

/** `*.name.*`: the marker sits after a non-empty stem and before a non-empty extension. */
function hasInfix(base: string, infix: string): boolean {
  const i = base.indexOf(infix);
  return i > 0 && i + infix.length < base.length;
}

export function classifyFile(path: string): SmartDiffRole {
  const lower = normalizePath(path).toLowerCase();
  const segments = lower.split('/');
  const base = segments[segments.length - 1] ?? '';
  const dirs = segments.slice(0, -1);

  if (
    base.endsWith('.lock') ||
    BOILERPLATE_BASENAMES.has(base) ||
    hasDir(dirs, BOILERPLATE_DIRS) ||
    base.endsWith('.snap') ||
    hasInfix(base, '.generated.') ||
    base.endsWith('.min.js')
  ) {
    return 'boilerplate';
  }

  if (endsWithAny(base, TEST_SUFFIXES) || hasDir(dirs, TEST_DIRS)) return 'tests';

  if (
    WIRING_BASENAMES.has(base) ||
    hasInfix(base, '.config.') ||
    (base.startsWith('tsconfig') && base.endsWith('.json')) ||
    base.startsWith('.eslintrc') ||
    base.startsWith('.env') ||
    (base.startsWith('docker-compose') && base.endsWith('.yml')) ||
    hasDir(dirs, WIRING_DIRS)
  ) {
    return 'wiring';
  }

  if (
    base.endsWith('.md') ||
    hasDir(dirs, DOCS_DIRS) ||
    DOCS_BASENAME_PREFIXES.some((p) => base.startsWith(p)) ||
    base === 'license'
  ) {
    return 'docs';
  }

  return 'core';
}

function compareFiles(a: SmartDiffFile, b: SmartDiffFile): number {
  const churn = b.additions + b.deletions - (a.additions + a.deletions);
  if (churn !== 0) return churn;
  return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
}

/** Group files by role (all five groups always present), churn desc then path asc. */
export function buildSmartDiff(
  files: readonly SmartDiffInputFile[],
  options: BuildSmartDiffOptions = {},
): SmartDiff {
  const byRole = new Map<SmartDiffRole, SmartDiffFile[]>(DISPLAY_ORDER.map((r) => [r, []]));
  let totalLines = 0;
  for (const f of files) {
    totalLines += f.additions + f.deletions;
    byRole.get(classifyFile(f.path))!.push({
      path: f.path,
      additions: f.additions,
      deletions: f.deletions,
      finding_lines: [...(options.findingLines?.get(f.path) ?? [])],
    });
  }
  const groups: SmartDiffGroup[] = DISPLAY_ORDER.map((role) => ({
    role,
    files: byRole.get(role)!.sort(compareFiles),
  }));
  return {
    head_sha: options.headSha ?? null,
    groups,
    split_suggestion: { too_big: false, total_lines: totalLines, proposed_splits: [] },
  };
}
