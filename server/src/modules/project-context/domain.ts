/**
 * Project-context rules (M5, SPEC-01): glob matching, document type and title,
 * the listing selection and the path-safety rules. Pure — no I/O, no clock.
 */
import type { ContextDocAgent, ContextDocType } from '@devdigest/shared';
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

/** A direct attachment: an agent reads this document of the repository. */
export type UsageDirect = { agent: ContextDocAgent; path: string };
/** An enabled link from an agent to a skill. */
export type UsageLink = { agent: ContextDocAgent; skillId: string };

function byNameThenId(a: ContextDocAgent, b: ContextDocAgent): number {
  const an = a.name.toLowerCase();
  const bn = b.name.toLowerCase();
  if (an !== bn) return an < bn ? -1 : 1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

/**
 * Agents that read each document: direct attachments plus paths inherited
 * through enabled skills. One entry per agent per path, sorted by name
 * (ignoring case) then id.
 */
export function usedByPath(input: {
  direct: UsageDirect[];
  links: UsageLink[];
  enabledSkillIds: ReadonlySet<string>;
  skillDocs: ReadonlyMap<string, readonly string[]>;
}): Map<string, ContextDocAgent[]> {
  const byPath = new Map<string, Map<string, ContextDocAgent>>();
  const add = (path: string, agent: ContextDocAgent) => {
    const agents = byPath.get(path) ?? new Map<string, ContextDocAgent>();
    agents.set(agent.id, { id: agent.id, name: agent.name });
    byPath.set(path, agents);
  };
  for (const d of input.direct) add(d.path, d.agent);
  for (const l of input.links) {
    if (!input.enabledSkillIds.has(l.skillId)) continue;
    for (const path of input.skillDocs.get(l.skillId) ?? []) add(path, l.agent);
  }
  const out = new Map<string, ContextDocAgent[]>();
  for (const [path, agents] of byPath) out.set(path, [...agents.values()].sort(byNameThenId));
  return out;
}
