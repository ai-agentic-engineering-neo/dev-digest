/**
 * Project-context rules (M5, SPEC-01): glob matching, document type and title,
 * the listing selection and the path-safety rules. Pure — no I/O, no clock.
 */
import type { ContextDocType } from '@devdigest/shared';
import { EXCLUDED_DIRS, MAX_CONTEXT_DOCS, MAX_CONTEXT_DOC_BYTES } from './constants.js';

/** What a run read for the attached paths of one repository. */
export type ContextRunRead = {
  cloned: boolean;
  commit: string | null;
  docs: { path: string; content: string | null }[];
};

const REGEX_META = /[.+^$()|[\]\\]/;

/**
 * Anchored glob → RegExp. `**` + `/` = zero or more whole segments, a trailing
 * `/**` = everything below, `*` = a run of non-`/`, `?` = one non-`/`,
 * `{a,b}` = alternation (no nesting). Everything else is literal.
 */
export function globToRegExp(glob: string): RegExp {
  let out = '';
  let inBrace = false;
  for (let i = 0; i < glob.length; i++) {
    const c = glob.charAt(i);
    if (c === '*') {
      if (glob.charAt(i + 1) === '*') {
        if (glob.charAt(i + 2) === '/') {
          out += '(?:[^/]+/)*';
          i += 2;
        } else {
          out += '.*';
          i += 1;
        }
      } else {
        out += '[^/]*';
      }
    } else if (c === '?') {
      out += '[^/]';
    } else if (c === '{' && !inBrace && glob.indexOf('}', i) !== -1) {
      inBrace = true;
      out += '(?:';
    } else if (c === '}' && inBrace) {
      inBrace = false;
      out += ')';
    } else if (c === ',' && inBrace) {
      out += '|';
    } else if (REGEX_META.test(c) || c === '{' || c === '}') {
      out += `\\${c}`;
    } else {
      out += c;
    }
  }
  return new RegExp(`^${out}$`);
}

export function matchesAnyGlob(path: string, globs: readonly string[]): boolean {
  return globs.some((g) => globToRegExp(g).test(path));
}

export function isMarkdownPath(path: string): boolean {
  return path.endsWith('.md');
}

export function isInExcludedDir(path: string): boolean {
  const dirs = path.split('/').slice(0, -1);
  return dirs.some((d) => (EXCLUDED_DIRS as readonly string[]).includes(d));
}

const DIR_TYPES: Record<string, ContextDocType> = { specs: 'spec', docs: 'doc', insights: 'insight' };

export function docTypeFor(path: string): ContextDocType {
  const segments = path.split('/');
  if (segments[segments.length - 1] === 'INSIGHTS.md') return 'insight';
  for (let i = segments.length - 2; i >= 0; i--) {
    const type = DIR_TYPES[segments[i] ?? ''];
    if (type) return type;
  }
  return 'doc';
}

/** The first `# ` heading in the (already capped) head, else the file's base name. */
export function titleFrom(head: string, path: string): string {
  for (const line of head.split('\n')) {
    if (line.startsWith('# ')) return line.slice(2).trim();
  }
  return path.slice(path.lastIndexOf('/') + 1);
}

export function estimateTokens(sizeBytes: number): number {
  return Math.ceil(sizeBytes / 4);
}

export function selectDocuments(
  files: readonly { path: string; size: number }[],
  globs: readonly string[],
): { files: { path: string; size: number }[]; truncated: boolean } {
  const regexes = globs.map(globToRegExp);
  const kept = files
    .filter(
      (f) =>
        isMarkdownPath(f.path) &&
        !isInExcludedDir(f.path) &&
        f.size <= MAX_CONTEXT_DOC_BYTES &&
        regexes.some((r) => r.test(f.path)),
    )
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { files: kept.slice(0, MAX_CONTEXT_DOCS), truncated: kept.length > MAX_CONTEXT_DOCS };
}

/** A path that is safe to look up: non-empty, relative, no `..`, no NUL. */
export function isSafeContextPath(p: string): boolean {
  if (p.length === 0) return false;
  if (p.startsWith('/') || p.startsWith('\\') || /^[A-Za-z]:/.test(p)) return false;
  if (p.includes('..') || p.includes('\0')) return false;
  return true;
}

/** The first path that is unsafe or not in the current listing, else null. */
export function firstInvalidContextPath(paths: readonly string[], listed: ReadonlySet<string>): string | null {
  for (const p of paths) {
    if (!isSafeContextPath(p) || !listed.has(p)) return p;
  }
  return null;
}

export function dedupePaths(paths: readonly string[]): string[] {
  return [...new Set(paths)];
}

/** Order-sensitive comparison of two attached path lists. */
export function contextPathsChanged(prev: readonly string[], next: readonly string[]): boolean {
  return prev.length !== next.length || prev.some((p, i) => p !== next[i]);
}
