import type {
  IntentClassification,
  IntentConfidence,
  IntentSource,
  IntentSourceKind,
  PrIntentRecord,
  RunTraceIntent,
  ScopeFilteredFinding,
  Finding,
} from '@devdigest/shared';
import {
  ITEM_MAX_CHARS,
  MAX_UNAVAILABLE_SOURCES,
  MISSING_CONTEXT_MAX_ITEMS,
  SCOPE_MAX_ITEMS,
  SUMMARY_MAX_CHARS,
} from './constants.js';

/**
 * Domain ring of the intent module: pure rules. Link parsing decides what the
 * server may fetch (same-repo GitHub only) and what it lists as unavailable;
 * the caps, confidence and staleness rules shape what is stored and used.
 */

export interface RepoCoords {
  owner: string;
  name: string;
}

/** A linked issue or PR to fetch through the GitHub API. */
export interface IssueRef {
  repo: RepoCoords;
  number: number;
  /** `#12` (same repo) or `owner/repo#12`. */
  ref: string;
}

/** A spec/plan markdown file in the PR's repo. `ref` null = read at the PR head SHA. */
export interface DocRef {
  kind: 'spec' | 'plan';
  path: string;
  gitRef: string | null;
  /** Display ref: the repo-relative path or the sanitized URL. */
  ref: string;
}

export interface UnavailableRef {
  kind: IntentSourceKind;
  ref: string;
  reason: string;
}

export interface DocLinks {
  docs: DocRef[];
  unavailable: UnavailableRef[];
}

export interface IssueLinks {
  /** Same-repo issues/PRs to fetch. */
  refs: IssueRef[];
  /** Issues in other repos: listed, never fetched with the user's token. */
  unavailable: UnavailableRef[];
}

/**
 * Only this much of the description is scanned for links. The prompt uses far less, and a bound keeps
 * the regex scans cheap on a hostile body (GitHub allows 65,536 chars).
 */
export const MAX_PARSE_CHARS = 20_000;

/** The stored intent a review run uses, and how it relates to the reviewed head. */
export interface ReviewIntentContext {
  record: PrIntentRecord;
  /** The intent was derived for another head SHA than the one reviewed. */
  stale: boolean;
  /** A stored intent was reused (no classifier call in this run). */
  reused: boolean;
}

// ------------------------------------------------------------------ refs

/**
 * A reference without query string or fragment (URLs keep origin + path). In
 * plain refs a `#` followed only by digits is an issue number (`#12`,
 * `owner/repo#12`) and stays.
 */
export function sanitizeRef(ref: string): string {
  const trimmed = ref.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      return `${u.origin}${u.pathname}`;
    } catch {
      /* fall through to the plain cut */
    }
  }
  const noQuery = trimmed.split('?', 1)[0] ?? '';
  const hash = noQuery.indexOf('#');
  if (hash < 0 || /^\d+$/.test(noQuery.slice(hash + 1))) return noQuery;
  return noQuery.slice(0, hash);
}

const URL_RE = /https?:\/\/[^\s<>()[\]"'`]+/gi;
const IMAGE_EXT = /\.(png|jpe?g|gif|svg|webp|bmp|ico|mp4|mov|webm)$/i;
const GITHUB_HOSTS = new Set(['github.com', 'www.github.com']);
/** Hosts that serve attachments/images, never tickets or specs. */
const IGNORED_HOSTS = /(^|\.)githubusercontent\.com$|(^|\.)shields\.io$/i;

/** Drops trailing `.,;:!?`. A loop, not `/[.,;:!?]+$/`: that regex is quadratic on long punctuation runs. */
function trimTrailingPunct(u: string): string {
  let end = u.length;
  while (end > 0 && '.,;:!?'.includes(u[end - 1]!)) end--;
  return u.slice(0, end);
}

function extractUrls(text: string): string[] {
  return (text.match(URL_RE) ?? []).map(trimTrailingPunct);
}

export function sameRepo(a: RepoCoords, b: RepoCoords): boolean {
  return a.owner.toLowerCase() === b.owner.toLowerCase() && a.name.toLowerCase() === b.name.toLowerCase();
}

function issueRefLabel(repo: RepoCoords, target: RepoCoords, n: number): string {
  return sameRepo(repo, target) ? `#${n}` : `${target.owner}/${target.name}#${n}`;
}

function docKind(path: string): 'spec' | 'plan' {
  return /plan/i.test(path) ? 'plan' : 'spec';
}

function isMarkdown(path: string): boolean {
  return /\.md$/i.test(path);
}

/** Repo-relative path without `..`, leading `/` or `./`; null when unsafe. */
function safeRepoPath(raw: string): string | null {
  const path = raw.replace(/^\.\//, '');
  if (path.length === 0 || path.startsWith('/')) return null;
  const segments = path.split('/');
  if (segments.some((s) => s === '' || s === '.' || s === '..')) return null;
  return path;
}

function decode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

// `(?:\s*:)?\s+`, not `\s*:?\s+`: the latter splits one whitespace run in O(n) ways and backtracks quadratically.
const CLOSING_KEYWORD_RE =
  /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)(?:\s*:)?\s+(?:([\w.-]+)\/([\w.-]+))?#(\d+)\b/gi;

/**
 * Issues/PRs the description points at: closing keywords with `#N` or
 * `owner/repo#N`, and plain github.com issue/PR URLs. The PR itself is skipped.
 * Refs to other repos go to `unavailable` ("cross-repo link"): the PR author picks
 * them, and fetching them would read whatever the user's token can see.
 */
export function parseIssueRefs(body: string | null, repo: RepoCoords, prNumber: number): IssueLinks {
  if (!body) return { refs: [], unavailable: [] };
  const text = body.slice(0, MAX_PARSE_CHARS);
  const refs: IssueRef[] = [];
  const unavailable: UnavailableRef[] = [];
  const seen = new Set<string>();
  const add = (target: RepoCoords, n: number) => {
    if (!Number.isInteger(n) || n <= 0) return;
    if (sameRepo(repo, target) && n === prNumber) return;
    const ref = issueRefLabel(repo, target, n);
    const key = ref.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    if (sameRepo(repo, target)) refs.push({ repo: target, number: n, ref });
    else unavailable.push({ kind: 'linked_issue', ref, reason: 'cross-repo link' });
  };
  for (const m of text.matchAll(CLOSING_KEYWORD_RE)) {
    const target = m[1] && m[2] ? { owner: m[1], name: m[2] } : repo;
    add(target, Number(m[3]));
  }
  for (const raw of extractUrls(text)) {
    const u = tryUrl(raw);
    if (!u || !GITHUB_HOSTS.has(u.hostname.toLowerCase())) continue;
    const [owner, name, type, num] = u.pathname.split('/').filter(Boolean);
    if (!owner || !name || (type !== 'issues' && type !== 'pull') || !num || !/^\d+$/.test(num)) continue;
    add({ owner, name }, Number(num));
  }
  return { refs, unavailable };
}

function tryUrl(raw: string): URL | null {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

/** Guess what a link we cannot fetch was meant to be (for the source list). */
function unavailableKind(u: URL): IntentSourceKind {
  const text = `${u.hostname}${u.pathname}`;
  if (/plan/i.test(u.pathname)) return 'plan';
  if (/jira|atlassian|linear\.app|youtrack|trello|asana|\/issues?\/|\/browse\/|ticket/i.test(text)) {
    return 'linked_issue';
  }
  return 'spec';
}

const RELATIVE_MD_RE = /(?:^|[\s([`'"])((?:\.\/)?(?:[\w.-]+\/)*[\w.-]+\.md)(?=$|[\s)\]`'".,;:!?#])/gim;

/**
 * Spec/plan documents the description links: same-repo `github.com/<o>/<r>/blob/<ref>/<path>.md`
 * (read at the URL's ref) and repo-relative `*.md` paths (read at the PR head).
 * Everything else that looks like a reference is listed as unavailable, never
 * fetched: other hosts (Jira, Notion, Google Docs, …), tree links, cross-repo
 * blobs, wiki pages. GitHub issue/PR URLs are handled by `parseIssueRefs`.
 */
export function parseDocLinks(body: string | null, repo: RepoCoords): DocLinks {
  if (!body) return { docs: [], unavailable: [] };
  const text = body.slice(0, MAX_PARSE_CHARS);
  const docs: DocRef[] = [];
  const unavailable: UnavailableRef[] = [];
  const seenDocs = new Set<string>();
  const seenUnavailable = new Set<string>();

  const addDoc = (path: string, gitRef: string | null, ref: string) => {
    const key = `${gitRef ?? ''}:${path}`;
    if (seenDocs.has(key)) return;
    seenDocs.add(key);
    docs.push({ kind: docKind(path), path, gitRef, ref });
  };
  const addUnavailable = (kind: IntentSourceKind, ref: string, reason: string) => {
    if (seenUnavailable.has(ref) || unavailable.length >= MAX_UNAVAILABLE_SOURCES) return;
    seenUnavailable.add(ref);
    unavailable.push({ kind, ref, reason });
  };

  const urls = extractUrls(text);
  for (const raw of urls) {
    const u = tryUrl(raw);
    if (!u) continue;
    const host = u.hostname.toLowerCase();
    const ref = sanitizeRef(raw);
    if (IGNORED_HOSTS.test(host) || IMAGE_EXT.test(u.pathname)) continue;
    if (!GITHUB_HOSTS.has(host)) {
      addUnavailable(unavailableKind(u), ref, 'not a GitHub link');
      continue;
    }
    const [owner, name, type, gitRef, ...rest] = u.pathname.split('/').filter(Boolean).map(decode);
    if (!owner || !name || !type) continue;
    if (type === 'issues' || type === 'pull') continue;
    const target = { owner, name };
    if (type === 'tree') {
      addUnavailable('spec', ref, 'directory link');
    } else if (type === 'wiki') {
      addUnavailable('spec', ref, 'wiki page');
    } else if (type === 'blob' && gitRef) {
      const path = safeRepoPath(rest.join('/'));
      if (!path || !isMarkdown(path)) continue;
      if (!sameRepo(repo, target)) addUnavailable(docKind(path), ref, 'cross-repo link');
      else addDoc(path, gitRef, ref);
    }
  }

  // Repo-relative markdown paths, outside of URLs.
  const withoutUrls = urls.reduce((acc, u) => acc.split(u).join(' '), text);
  for (const m of withoutUrls.matchAll(RELATIVE_MD_RE)) {
    const path = safeRepoPath(m[1] ?? '');
    if (path) addDoc(path, null, path);
  }
  return { docs, unavailable };
}

// ------------------------------------------------------------------ caps

function clip(text: string, max: number): string {
  const t = text.trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

function capList(items: string[], maxItems: number): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of items) {
    const item = clip(raw, ITEM_MAX_CHARS);
    if (item.length === 0 || seen.has(item.toLowerCase())) continue;
    seen.add(item.toLowerCase());
    out.push(item);
    if (out.length >= maxItems) break;
  }
  return out;
}

/** Length/count caps on the classifier's answer (applied in code, see server INSIGHTS). */
export function capIntent(c: IntentClassification): IntentClassification {
  return {
    summary: clip(c.summary, SUMMARY_MAX_CHARS),
    in_scope: capList(c.in_scope, SCOPE_MAX_ITEMS),
    out_of_scope: capList(c.out_of_scope, SCOPE_MAX_ITEMS),
    confidence: c.confidence,
    missing_context: capList(c.missing_context, MISSING_CONTEXT_MAX_ITEMS),
  };
}

const LEVELS: IntentConfidence[] = ['low', 'medium', 'high'];

/**
 * Confidence after the server's source checks. Never higher than the model's:
 * no description and no fetched issue/doc → low; each unavailable source lowers
 * one level.
 */
export function finalConfidence(
  model: IntentConfidence,
  facts: { hasDescription: boolean; fetchedContext: number; unavailable: number },
): IntentConfidence {
  let level = LEVELS.indexOf(model);
  if (!facts.hasDescription && facts.fetchedContext === 0) level = 0;
  level = Math.max(0, level - Math.max(0, facts.unavailable));
  return LEVELS[level]!;
}

/**
 * Missing context = one line per unavailable source (facts, first), then what
 * the model says it missed. Deduplicated, capped.
 */
export function mergeMissingContext(model: string[], unavailable: UnavailableRef[]): string[] {
  const facts = unavailable.map((u) => `${u.kind.replace('_', ' ')} ${u.ref} could not be read (${u.reason})`);
  return capList([...facts, ...model], MISSING_CONTEXT_MAX_ITEMS);
}

/** Stale when the PR head moved since the intent was derived ('' = pre-M3 row, always stale). */
export function isStale(intentHeadSha: string, currentHeadSha: string | null): boolean {
  if (!currentHeadSha) return false;
  return intentHeadSha !== currentHeadSha;
}

// ------------------------------------------------------------------ review use

/** The scope filter acts only on a fresh intent with medium/high confidence (tag only otherwise). */
export function scopeFilterApplies(ctx: ReviewIntentContext): boolean {
  return !ctx.stale && ctx.record.confidence !== 'low';
}

/** The slice of the intent the reviewer prompt gets. */
export function toReviewIntent(record: PrIntentRecord): {
  summary: string;
  in_scope: string[];
  out_of_scope: string[];
  confidence: IntentConfidence;
} {
  return {
    summary: record.summary,
    in_scope: record.in_scope,
    out_of_scope: record.out_of_scope,
    confidence: record.confidence,
  };
}

function filtered(f: Finding): ScopeFilteredFinding {
  return { title: f.title, file: f.file, line: f.start_line, severity: f.severity };
}

/** `RunTrace.intent`: which intent the run used and what the scope filter did with it. */
export function runTraceIntent(
  ctx: ReviewIntentContext,
  scope: { applied: boolean; dropped: { finding: Finding }[]; collapsed: Finding[] },
): RunTraceIntent {
  return {
    derived_at: ctx.record.derived_at,
    head_sha: ctx.record.head_sha,
    model: ctx.record.model,
    confidence: ctx.record.confidence,
    stale: ctx.stale,
    reused: ctx.reused,
    call: ctx.reused ? null : (ctx.record.trace ?? null),
    scope_filter: {
      applied: scope.applied,
      dropped: scope.dropped.map((d) => filtered(d.finding)),
      collapsed: scope.collapsed.map(filtered),
    },
  };
}

/** Source list entry for the call record (no chars/reason). */
export function traceSources(sources: IntentSource[]): { kind: IntentSourceKind; ref: string; status: IntentSource['status'] }[] {
  return sources.map((s) => ({ kind: s.kind, ref: s.ref, status: s.status }));
}

/**
 * Token estimate per prompt part: the tokenizer counts the whole prompt once and
 * the total is shared out by character share (the builder returns sizes, not text).
 */
export function partsWithTokens(
  parts: { name: string; chars: number }[],
  totalTokens: number,
): { name: string; chars: number; tokens_est: number }[] {
  const totalChars = parts.reduce((n, p) => n + p.chars, 0);
  return parts.map((p) => ({
    name: p.name,
    chars: p.chars,
    tokens_est: totalChars > 0 ? Math.round((p.chars / totalChars) * totalTokens) : 0,
  }));
}

// ------------------------------------------------------------------ log lines

function formatCost(cost: number | null): string {
  return cost === null ? 'cost n/a' : `cost $${cost.toFixed(4)}`;
}

/**
 * The classifier call as one Live Log line (the persisted log keeps only
 * `{t, kind, msg}`, so the numbers live in the text). Sizes and refs only,
 * never prompt text.
 */
export function classifierLogLine(trace: {
  provider: string;
  model: string;
  parts: { name: string; chars: number; tokens_est: number }[];
  tokens_in: number;
  tokens_out: number;
  cost_usd: number | null;
  attempts: number;
  duration_ms: number;
  sources: { kind: string; ref: string; status: string }[];
  confidence: IntentConfidence;
}): string {
  const parts = trace.parts.map((p) => `${p.name}=${p.chars}`).join(', ');
  const tokensEst = trace.parts.reduce((n, p) => n + p.tokens_est, 0);
  const sources = trace.sources.map((s) => `${s.kind} ${s.ref} ${s.status}`).join('; ');
  return (
    `intent_classifier call: ${trace.provider}/${trace.model} · parts (chars) ${parts} · ~${tokensEst} tokens est · ` +
    `tokens ${trace.tokens_in} in / ${trace.tokens_out} out · ${formatCost(trace.cost_usd)} · ` +
    `${trace.attempts} attempt(s) · ${trace.duration_ms}ms · confidence ${trace.confidence} · sources: ${sources || 'none'}`
  );
}

/** One Live Log line about the intent a review uses. */
export function reviewIntentLine(ctx: ReviewIntentContext): string {
  const r = ctx.record;
  const origin = ctx.reused ? 'stored intent reused' : 'intent derived';
  const head = r.head_sha ? r.head_sha.slice(0, 7) : 'unknown head';
  const filter = scopeFilterApplies(ctx) ? 'scope filter on' : 'scope filter tag only';
  return `Intent: ${origin} (${head}, confidence ${r.confidence}${ctx.stale ? ', stale' : ''}) — ${filter}`;
}
