import type { RepoRef } from '@devdigest/shared';
import {
  DOC_EXTENSIONS,
  GITHUB_HOST,
  MAX_BLOB_REF_SEGMENTS,
  MAX_DOCS,
  MAX_DOC_PATH_CHARS,
  MAX_EXTERNAL_TICKETS,
  MAX_TICKETS,
  RAW_HOST,
  TICKET_KEY_DENYLIST,
} from '../constants.js';
import type { DocRef, TicketRef } from '../types.js';

/**
 * Pure parsing of PR text into references (issues, tickets, plan/spec links).
 * No I/O: the service decides what to fetch. Links are untrusted input, so doc
 * links are accepted only for the PR's own repo on two exact hosts.
 */

const sameRepo = (o: string, r: string, repo: RepoRef) =>
  o.toLowerCase() === repo.owner.toLowerCase() && r.toLowerCase() === repo.name.toLowerCase();

/** Removes fenced and inline code, `>` quotes and HTML comments (references there don't count). */
export function stripNonProse(text: string): string {
  return text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/(^|\n)[ \t]*(```|~~~)[^\n]*\n[\s\S]*?(\n[ \t]*\2[^\n]*|$)/g, '$1')
    .replace(/`[^`\n]*`/g, '')
    .split('\n')
    .filter((l) => !/^\s*>/.test(l))
    .join('\n');
}

const KEYWORD = String.raw`\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+`;

/** Same-repo issue numbers a closing keyword points at (`closes #1`, `fixes o/r#1`, `closes <issue URL>`). */
export function extractClosingRefs(prose: string, repo: RepoRef): number[] {
  const out: number[] = [];
  const short = new RegExp(`${KEYWORD}(?:([\\w.-]+)\\/([\\w.-]+))?#(\\d+)\\b`, 'gi');
  for (const m of prose.matchAll(short)) {
    const [, o, r, n] = m;
    if (!o || !r || sameRepo(o, r, repo)) out.push(Number(n));
  }
  const url = new RegExp(
    `${KEYWORD}https?:\\/\\/github\\.com\\/([\\w.-]+)\\/([\\w.-]+)\\/issues\\/(\\d+)\\b`,
    'gi',
  );
  for (const m of prose.matchAll(url)) {
    if (sameRepo(m[1]!, m[2]!, repo)) out.push(Number(m[3]));
  }
  return [...new Set(out)];
}

/** Same-repo issue numbers mentioned as `#N` or by issue URL. */
export function extractIssueMentions(prose: string, repo: RepoRef): number[] {
  const out: number[] = [];
  for (const m of prose.matchAll(/(?<![\w/])#(\d+)\b/g)) out.push(Number(m[1]));
  for (const m of prose.matchAll(/https?:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/issues\/(\d+)\b/gi)) {
    if (sameRepo(m[1]!, m[2]!, repo)) out.push(Number(m[3]));
  }
  return [...new Set(out)];
}

/** Issue number encoded in a branch name (`123-foo`, `feat/123-foo`, `issue-123`, `gh-123`). */
export function branchIssueNumber(branch: string): number | null {
  const m = branch.match(/(?:^|\/)(?:issue-|gh-)?(\d{1,6})(?:[-_]|$)/i);
  return m ? Number(m[1]) : null;
}

/** Jira-style keys and Linear issue URLs (referenced only, never fetched). */
export function extractExternalTickets(title: string, branch: string, prose: string): string[] {
  const found: string[] = [];
  const text = `${title}\n${branch}\n${prose}`;
  for (const m of text.matchAll(/\b([A-Z][A-Z0-9]{1,9})-(\d{1,6})\b/g)) {
    if ((TICKET_KEY_DENYLIST as readonly string[]).includes(m[1]!)) continue;
    found.push(`${m[1]}-${m[2]}`);
  }
  for (const m of text.matchAll(/linear\.app\/[\w-]+\/issue\/([A-Za-z][A-Za-z0-9]*-\d+)/gi)) {
    found.push(m[1]!.toUpperCase());
  }
  return [...new Set(found)].slice(0, MAX_EXTERNAL_TICKETS);
}

const extOf = (path: string): string => {
  const base = path.split('/').pop() ?? '';
  const i = base.lastIndexOf('.');
  return i > 0 ? base.slice(i).toLowerCase() : '';
};
const isDocExt = (path: string) => (DOC_EXTENSIONS as readonly string[]).includes(extOf(path));

type Validated = { ok: true; segments: string[] } | { ok: false; reason: string };

/** Decodes + validates path segments: no traversal, no backslash/NUL, bounded length. */
function validateSegments(raw: string[]): Validated {
  const segments: string[] = [];
  for (const s of raw) {
    let d: string;
    try {
      d = decodeURIComponent(s);
    } catch {
      return { ok: false, reason: 'invalid path encoding' };
    }
    if (d === '..' || d.includes('/') || d.includes('\\') || d.includes('\0')) {
      return { ok: false, reason: 'unsafe path' };
    }
    segments.push(d);
  }
  if (segments.join('/').length > MAX_DOC_PATH_CHARS) return { ok: false, reason: 'path too long' };
  return { ok: true, segments };
}

/** Candidates for `<ref...>/<path...>` where the ref may contain slashes. */
function refPathCandidates(rest: string[]): DocRef['candidates'] {
  const out: DocRef['candidates'] = [];
  const max = Math.min(MAX_BLOB_REF_SEGMENTS, rest.length - 1);
  for (let k = 1; k <= max; k += 1) out.push({ path: rest.slice(k).join('/'), ref: 'head' });
  out.push({ path: rest.slice(1).join('/'), ref: rest[0]! });
  return out;
}

type Classified =
  | { kind: 'ref'; ref: DocRef }
  | { kind: 'skip'; reason: string }
  | { kind: 'ignore' };

function classify(target: string, repo: RepoRef): Classified {
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('//');
  if (hasScheme) {
    let url: URL;
    try {
      url = new URL(target.startsWith('//') ? `https:${target}` : target);
    } catch {
      return { kind: 'ignore' };
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return { kind: 'ignore' };
    const host = url.hostname.toLowerCase();
    const parts = url.pathname.split('/').filter((p) => p.length > 0);
    if (host === GITHUB_HOST) {
      if (parts.length < 5 || parts[2] !== 'blob') return { kind: 'ignore' };
      if (!sameRepo(parts[0]!, parts[1]!, repo)) return { kind: 'skip', reason: 'other repository' };
      return buildRef(target, parts.slice(3));
    }
    if (host === RAW_HOST) {
      if (parts.length < 4) return { kind: 'ignore' };
      if (!sameRepo(parts[0]!, parts[1]!, repo)) return { kind: 'skip', reason: 'other repository' };
      return buildRef(target, parts.slice(2));
    }
    return isDocExt(url.pathname) ? { kind: 'skip', reason: 'host not allowed' } : { kind: 'ignore' };
  }
  // Relative markdown target: strip query/hash; pure anchors are not documents.
  const path = target.split(/[?#]/)[0]!.replace(/^(\.\/)+/, '').replace(/^\/+/, '');
  if (path.length === 0) return { kind: 'ignore' };
  const v = validateSegments(path.split('/'));
  if (!v.ok) return { kind: 'skip', reason: v.reason };
  if (!isDocExt(path)) return extOf(path) ? { kind: 'skip', reason: 'not a text document' } : { kind: 'ignore' };
  return { kind: 'ref', ref: { display: target, candidates: [{ path: v.segments.join('/'), ref: 'head' }] } };
}

function buildRef(display: string, rest: string[]): Classified {
  const v = validateSegments(rest);
  if (!v.ok) return { kind: 'skip', reason: v.reason };
  if (v.segments.length < 2) return { kind: 'ignore' };
  if (!isDocExt(v.segments[v.segments.length - 1]!)) {
    return { kind: 'skip', reason: 'not a text document' };
  }
  return { kind: 'ref', ref: { display, candidates: refPathCandidates(v.segments) } };
}

/** Plan/spec links of the PR's own repo (blob, raw, relative markdown), plus the rejected ones. */
export function extractDocLinks(
  prose: string,
  repo: RepoRef,
): { refs: DocRef[]; skipped: { link: string; reason: string }[] } {
  const targets = new Set<string>();
  for (const m of prose.matchAll(/(?<!!)\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
    targets.add(m[1]!);
  }
  for (const m of prose.matchAll(/https?:\/\/[^\s)<>\]"']+/g)) targets.add(m[0].replace(/[.,;:]+$/, ''));

  const refs: DocRef[] = [];
  const skipped: { link: string; reason: string }[] = [];
  const seen = new Set<string>();
  for (const target of targets) {
    const c = classify(target, repo);
    if (c.kind === 'ignore') continue;
    if (c.kind === 'skip') {
      skipped.push({ link: target, reason: c.reason });
      continue;
    }
    const first = c.ref.candidates[0]!;
    const key = `${first.path}@${first.ref}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (refs.length >= MAX_DOCS) skipped.push({ link: target, reason: 'limit' });
    else refs.push(c.ref);
  }
  return { refs, skipped };
}

/** Distinct tickets in priority order closing → branch → linked, capped. */
export function orderTickets(closing: number[], mentions: number[], branchN: number | null): TicketRef[] {
  const out: TicketRef[] = [];
  const seen = new Set<number>();
  const add = (number: number, strength: TicketRef['strength']) => {
    if (seen.has(number)) return;
    seen.add(number);
    out.push({ number, strength });
  };
  for (const n of closing) add(n, 'closing');
  if (branchN !== null) add(branchN, 'branch');
  for (const n of mentions) add(n, 'linked');
  return out.slice(0, MAX_TICKETS);
}
