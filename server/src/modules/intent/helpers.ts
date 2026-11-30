import { createHash } from 'node:crypto';
import {
  DOC_EXTENSIONS,
  MAX_DOCS,
  MAX_DOC_CHARS,
  MAX_ISSUES,
  MAX_TOTAL_SOURCE_CHARS,
} from './constants.js';
import { isSafeDocPath } from './doc-path.js';

/**
 * Pure, deterministic helpers for the Intent Layer (no I/O).
 * Known limitation: link extraction does not strip markdown code fences, so a
 * reference inside a fenced block is treated like any other mention.
 */

export interface IssueRef {
  owner: string;
  repo: string;
  number: number;
  direct: boolean;
}

const eq = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const NAME = '[A-Za-z0-9_.-]+';
// Alternation order matters: URL, then owner/repo#N, then bare #N.
const ISSUE_REF_RE = new RegExp(
  `https://github\\.com/(${NAME})/(${NAME})/issues/(\\d+)(?![\\w/])` +
    `|(?<![\\w./-])(${NAME})/(${NAME})#(\\d+)\\b` +
    `|(?<![\\w/&#])#(\\d+)\\b`,
  'g',
);
// "Direct" = a closing keyword immediately before the ref (our heuristic, not GitHub's full grammar). Only the ref right
// after the keyword counts: in "Fixes #1, #2" just #1 is direct. A negation right before the keyword cancels it.
const CLOSING_KW = '(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)';
const CLOSING_BEFORE_RE = new RegExp(`\\b${CLOSING_KW}\\s*:?\\s*$`, 'i');
const NEGATED_BEFORE_RE = new RegExp(
  `(?:\\b(?:not|never|cannot)|n['\u2019]t)\\s+(?:(?:yet|fully|really|completely)\\s+)?${CLOSING_KW}\\s*:?\\s*$`,
  'i',
);

export function extractIssueRefs(args: {
  title: string;
  body: string;
  owner: string;
  repo: string;
  ownNumber: number;
}): IssueRef[] {
  const { owner, repo, ownNumber } = args;
  const text = `${args.title}\n${args.body}`;
  const found = new Map<string, IssueRef>();

  for (const m of text.matchAll(ISSUE_REF_RE)) {
    let o = owner;
    let r = repo;
    let n: number;
    if (m[3] !== undefined) {
      // issue URL: same repo only
      if (!eq(m[1]!, owner) || !eq(m[2]!, repo)) continue;
      n = Number(m[3]);
    } else if (m[6] !== undefined) {
      o = m[4]!;
      r = m[5]!;
      n = Number(m[6]);
    } else {
      n = Number(m[7]);
    }
    if (!Number.isSafeInteger(n) || n <= 0) continue;
    if (eq(o, owner) && eq(r, repo) && n === ownNumber) continue;

    const before = text.slice(Math.max(0, (m.index ?? 0) - 40), m.index ?? 0);
    const direct = CLOSING_BEFORE_RE.test(before) && !NEGATED_BEFORE_RE.test(before);
    const key = `${o.toLowerCase()}/${r.toLowerCase()}#${n}`;
    const prev = found.get(key);
    if (prev) {
      if (direct) prev.direct = true;
    } else {
      found.set(key, { owner: o, repo: r, number: n, direct });
    }
  }

  const all = [...found.values()];
  return [...all.filter((x) => x.direct), ...all.filter((x) => !x.direct)].slice(0, MAX_ISSUES);
}

export type DocRef =
  | { kind: 'repo_doc'; path: string; direct?: boolean; unresolvedRef?: boolean }
  | { kind: 'url'; url: string };

export { isSafeDocPath };

const safeDecode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

const URL_RE = /https?:\/\/[^\s<>"'`)\]]+/gi;
const TRAILING_PUNCT_RE = /[.,;:!?]+$/;
const EXT_ALT = DOC_EXTENSIONS.map((e) => e.slice(1)).join('|');
const PATH_RE = new RegExp(
  `(?<![\\w@:/.\\-])((?:\\.{1,2}/|/)?[\\w.\\-]+(?:/[\\w.\\-]+)*\\.(?:${EXT_ALT}))(?![\\w/\\-])`,
  'gi',
);
const MD_LINK_TARGET_RE = /\]\(\s*<?([^)\s>]+)/g;

export function extractDocRefs(args: {
  title: string;
  body: string;
  owner: string;
  repo: string;
  branch: string;
  base: string;
  defaultBranch?: string;
  headSha: string;
}): DocRef[] {
  const { owner, repo } = args;
  const text = `${args.title}\n${args.body}`;
  const refs = [args.branch, args.base, args.defaultBranch, args.headSha]
    .filter((x): x is string => !!x)
    .sort((a, b) => b.length - a.length);

  const out: DocRef[] = [];
  const seen = new Set<string>();
  const addRepoDoc = (path: string, direct: boolean, unresolvedRef = false) => {
    if (!isSafeDocPath(path)) return;
    const key = `repo:${path}`;
    if (seen.has(key)) {
      if (direct) {
        const ex = out.find((d) => d.kind === 'repo_doc' && d.path === path);
        if (ex && ex.kind === 'repo_doc') ex.direct = true;
      }
      return;
    }
    seen.add(key);
    out.push({ kind: 'repo_doc', path, direct, ...(unresolvedRef ? { unresolvedRef } : {}) });
  };

  // 1. URLs
  for (const m of text.matchAll(URL_RE)) {
    const raw = m[0].replace(TRAILING_PUNCT_RE, '');
    let u: URL;
    try {
      u = new URL(raw);
    } catch {
      continue;
    }
    if (u.protocol !== 'https:') continue;
    if (u.hostname.toLowerCase() === 'github.com') {
      const segs = u.pathname.split('/').filter(Boolean);
      const [o, r, kind, ...rest] = segs;
      if (!o || !r || !eq(o, owner) || !eq(r, repo)) continue; // other repos skipped
      if ((kind !== 'blob' && kind !== 'tree') || rest.length === 0) continue;
      const joined = rest.map(safeDecode).join('/');
      let remainder: string | null = null;
      for (const ref of refs) {
        if (joined === ref) {
          remainder = '';
          break;
        }
        if (joined.startsWith(`${ref}/`)) {
          remainder = joined.slice(ref.length + 1);
          break;
        }
      }
      const unresolved = remainder === null;
      if (remainder === null) remainder = rest.slice(1).map(safeDecode).join('/');
      const path =
        kind === 'tree' ? (remainder ? `${remainder.replace(/\/+$/, '')}/README.md` : 'README.md') : remainder;
      addRepoDoc(path, true, unresolved);
      continue;
    }
    u.hash = '';
    const url = u.toString();
    const key = `url:${url}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push({ kind: 'url', url });
    }
  }

  // 2. Relative paths (URLs blanked out first)
  const noUrls = text.replace(URL_RE, (s) => ' '.repeat(s.length));
  const mdTargets = new Set<string>();
  for (const m of noUrls.matchAll(MD_LINK_TARGET_RE)) mdTargets.add(m[1]!);
  for (const m of noUrls.matchAll(PATH_RE)) {
    let p = m[1]!;
    p = p.replace(/^(?:\.\/)+/, '').replace(/^\/+/, '');
    if (p.startsWith('../')) continue;
    addRepoDoc(p, mdTargets.has(m[1]!));
  }

  const ordered = [
    ...out.filter((d) => d.kind === 'repo_doc' && d.direct),
    ...out.filter((d) => !(d.kind === 'repo_doc' && d.direct)),
  ];
  return ordered.slice(0, MAX_DOCS);
}

/**
 * Reconstruct the text of `path` if the unified diff adds it as a NEW file
 * (hunk header `@@ -0,0 +...`), else null. Works on raw diff text.
 */
export function addedFileFromDiff(diff: { raw: string }, path: string): string | null {
  const lines = diff.raw.split('\n');
  let i = 0;
  while (i < lines.length) {
    if (!lines[i]!.startsWith('diff --git')) {
      i++;
      continue;
    }
    let j = i + 1;
    while (j < lines.length && !lines[j]!.startsWith('diff --git')) j++;
    const section = lines.slice(i + 1, j);
    i = j;

    const plus = section.find((l) => l.startsWith('+++ '));
    if (!plus) continue;
    const p = plus.slice(4).replace(/^b\//, '').trim();
    if (p !== path) continue;
    const hunkIdx = section.findIndex((l) => /^@@ /.test(l));
    if (hunkIdx < 0) return null;
    const isNew =
      section.some((l) => l.startsWith('new file mode') || l === '--- /dev/null') ||
      /^@@ -0,0 \+/.test(section[hunkIdx]!);
    if (!isNew || !/^@@ -0,0 \+/.test(section[hunkIdx]!)) return null;
    const content: string[] = [];
    for (const l of section.slice(hunkIdx + 1)) {
      if (l.startsWith('+')) content.push(l.slice(1));
      else if (l.startsWith('\\')) continue; // "\ No newline at end of file"
      else if (/^@@ /.test(l)) continue;
    }
    return content.join('\n');
  }
  return null;
}

export function applySourceBudget<T extends { content: string }>(
  sources: T[],
  limits: { perDoc?: number; total?: number } = {},
): (T & { truncated: boolean })[] {
  const perDoc = limits.perDoc ?? MAX_DOC_CHARS;
  let remaining = limits.total ?? MAX_TOTAL_SOURCE_CHARS;
  const kept: (T & { truncated: boolean })[] = [];
  for (const s of sources) {
    if (remaining <= 0) break;
    const cap = Math.min(perDoc, remaining);
    const truncated = s.content.length > cap;
    const content = truncated ? s.content.slice(0, cap) : s.content;
    remaining -= content.length;
    kept.push({ ...s, content, truncated });
  }
  return kept;
}

function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(o)
        .sort()
        .map((k) => [k, canonical(o[k])]),
    );
  }
  return v;
}

export function intentInputHash(input: {
  title: string;
  body: string;
  branch: string;
  commits: string[];
  files: string[];
  provider: string;
  model: string;
  allowlist: string[];
  promptVersion: string | number;
}): string {
  const norm = { ...input, allowlist: [...input.allowlist].sort() };
  return createHash('sha256').update(JSON.stringify(canonical(norm))).digest('hex');
}

/** origin + pathname only: drops credentials, query and fragment. */
export function redactUrlForLog(url: string): string {
  try {
    const u = new URL(url);
    return `${u.origin}${u.pathname}`;
  } catch {
    return '[invalid-url]';
  }
}
