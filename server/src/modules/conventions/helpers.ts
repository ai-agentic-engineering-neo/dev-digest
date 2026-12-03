/**
 * Pure helpers of the conventions module (no I/O): classify, plan and budget
 * the convention files read from a repo clone.
 */
import type { ConventionFile, ConventionSource, RepoConventions } from '@devdigest/shared';
import {
  CONVENTION_PATTERNS,
  MAX_CONVENTION_FILES,
  MAX_CONVENTION_FILE_BYTES,
  MAX_FILE_CHARS,
  MAX_TOTAL_CHARS,
} from './constants.js';
import type { IndexView } from './types.js';

/** git-style glob (`*` / `?` do not cross `/`) → anchored RegExp, other chars escaped. */
function globToRegExp(glob: string): RegExp {
  let re = '';
  for (const ch of glob) {
    if (ch === '*') re += '[^/]*';
    else if (ch === '?') re += '[^/]';
    else re += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

const COMPILED = CONVENTION_PATTERNS.map(({ source, patterns }) => ({
  source,
  res: patterns.map(globToRegExp),
}));

/** Source of a repo-relative path, or null when it is not a convention file. */
export function classifyConventionPath(path: string): ConventionSource | null {
  for (const { source, res } of COMPILED) {
    if (res.some((re) => re.test(path))) return source;
  }
  return null;
}

const PRIORITY = new Map<ConventionSource, number>(
  CONVENTION_PATTERNS.map(({ source }, i) => [source, i]),
);

/**
 * Pick which listed files to read: priority by source, then path; deduplicated.
 * Oversized files and files over the count cap go to `omitted`.
 */
export function planConventionFiles(listed: { path: string; bytes: number }[]): {
  toRead: { path: string; source: ConventionSource; bytes: number }[];
  omitted: string[];
} {
  const seen = new Set<string>();
  const candidates: { path: string; source: ConventionSource; bytes: number }[] = [];
  for (const f of listed) {
    if (seen.has(f.path)) continue;
    seen.add(f.path);
    const source = classifyConventionPath(f.path);
    if (source) candidates.push({ path: f.path, source, bytes: f.bytes });
  }
  candidates.sort(
    (a, b) =>
      (PRIORITY.get(a.source) ?? 0) - (PRIORITY.get(b.source) ?? 0) || a.path.localeCompare(b.path),
  );
  const toRead: { path: string; source: ConventionSource; bytes: number }[] = [];
  const omitted: string[] = [];
  for (const c of candidates) {
    if (c.bytes > MAX_CONVENTION_FILE_BYTES || toRead.length >= MAX_CONVENTION_FILES) omitted.push(c.path);
    else toRead.push(c);
  }
  return { toRead, omitted };
}

/** Cut each file to MAX_FILE_CHARS and stop at MAX_TOTAL_CHARS overall (rest is omitted). */
export function applyBudget(
  read: { path: string; source: ConventionSource; bytes: number; content: string }[],
): { files: ConventionFile[]; omitted: string[] } {
  const files: ConventionFile[] = [];
  const omitted: string[] = [];
  let total = 0;
  for (const f of read) {
    const truncated = f.content.length > MAX_FILE_CHARS;
    const content = truncated ? f.content.slice(0, MAX_FILE_CHARS) : f.content;
    if (total + content.length > MAX_TOTAL_CHARS) {
      omitted.push(f.path);
      continue;
    }
    total += content.length;
    files.push({ path: f.path, source: f.source, bytes: f.bytes, content, truncated });
  }
  return { files, omitted };
}

/** Index state → the contract's `index` block. */
export function toIndexSummary(state: IndexView): RepoConventions['index'] {
  return {
    status: state.status,
    degraded: state.degraded ?? state.status !== 'full',
    reason: state.degradedReason ?? state.reason ?? null,
  };
}
