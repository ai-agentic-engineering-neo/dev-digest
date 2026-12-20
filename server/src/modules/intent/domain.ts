import { wrapUntrusted } from '@devdigest/reviewer-core';
import type {
  ChatMessage,
  IntentClassification,
  IntentRiskArea,
  IntentConfidence,
  IntentSource,
  IntentSourceKind,
  IssueRef,
} from '@devdigest/shared';
import {
  DOC_EXTENSIONS,
  INTENT_SYSTEM_PROMPT,
  MAX_BODY_CHARS,
  MAX_RAW_BODY_CHARS,
  MAX_BRANCH_CHARS,
  MAX_COMMITS,
  MAX_COMMIT_CHARS,
  MAX_DOCS,
  MAX_EXTERNAL_LABEL_CHARS,
  MAX_EXTERNAL_LINKS,
  MAX_INTENT_TEXT,
  MAX_PATHS,
  MAX_RISK_AREAS,
  MAX_RISK_LABEL_CHARS,
  MAX_RISK_PATH_RAW_CHARS,
  MAX_RISK_PATHS,
  MAX_SCOPE_ITEM_CHARS,
  MAX_SCOPE_ITEMS,
  MAX_TICKETS,
  MAX_TITLE_CHARS,
  MIN_BODY_CHARS,
  NON_TICKET_PREFIXES,
} from './constants.js';

/**
 * M3 Intent Layer: pure rules. Parsing never produces a URL to request: a doc
 * link becomes `(path, ref)` after validation, and the link shown to the user
 * is rebuilt from those parts, never taken from the raw text.
 */

export interface RepoName {
  owner: string;
  name: string;
}

/** What the intent reads of a stored pull request. */
export interface PullInput {
  title: string;
  body: string | null;
  branch: string;
  commits: { message: string; sha: string; committed_at?: string | null }[];
  files: { path: string; additions: number; deletions: number }[];
}

/** A source with the text that goes (fenced) into the classification prompt. */
export interface GatheredSource {
  source: IntentSource;
  /** Empty when the source is only recorded (external link, a fetch that failed). */
  text: string;
}

/** A validated link to a text file in the PR's own repository. */
export interface DocLink {
  path: string;
  /** `'head'` = the PR head SHA; anything else is a literal ref from a blob URL. */
  ref: string;
  /** Rebuilt from validated parts. */
  url: string;
}

export interface ParsedRefs {
  issues: IssueRef[];
  tickets: string[];
  docs: DocLink[];
  external: string[];
}

// ------------------------------------------------------------------ body

/**
 * Drops HTML comments (PR templates), collapses spaces and drops blank lines.
 * The body is author-controlled, so it is cut to `MAX_RAW_BODY_CHARS` first and
 * every step is linear (no backtracking regex over unbounded runs).
 */
export function stripBodyNoise(body: string): string {
  return removeHtmlComments(body.slice(0, MAX_RAW_BODY_CHARS))
    .replace(/[ \t]+/g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join('\n');
}

/** Replaces each closed `<!-- … -->` with a space; an unclosed one is kept as text. */
function removeHtmlComments(text: string): string {
  let out = '';
  let at = 0;
  for (;;) {
    const start = text.indexOf('<!--', at);
    if (start < 0) return out + text.slice(at);
    const end = text.indexOf('-->', start + 4);
    if (end < 0) return out + text.slice(at);
    out += `${text.slice(at, start)} `;
    at = end + 3;
  }
}

// ------------------------------------------------------------------ issues

const ISSUE_REF_RE =
  /https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/issues\/(\d+)|(?<![\w/.-])([\w.-]+)\/([\w.-]+)#(\d+)|(?<![\w/&#])#(\d+)\b/gi;

/**
 * Issue references in a body: `#N` (with or without a closing keyword),
 * `owner/repo#N` and `https://github.com/o/r/issues/N`. Deduplicated, in order
 * of appearance. Which refs are fetched (the PR's own repository only) is the
 * caller's policy: this only parses.
 */
export function parseIssueRefs(body: string, repo: RepoName): IssueRef[] {
  const seen = new Set<string>();
  const out: IssueRef[] = [];
  for (const m of body.slice(0, MAX_RAW_BODY_CHARS).matchAll(ISSUE_REF_RE)) {
    let ref: IssueRef;
    if (m[3]) ref = { owner: m[1]!, name: m[2]!, number: Number(m[3]) };
    else if (m[6]) ref = { owner: m[4]!, name: m[5]!, number: Number(m[6]) };
    else ref = { owner: repo.owner, name: repo.name, number: Number(m[7]) };
    if (!Number.isSafeInteger(ref.number) || ref.number <= 0) continue;
    const key = `${ref.owner}/${ref.name}#${ref.number}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(ref);
  }
  return out;
}

export function sameRepo(a: RepoName, b: RepoName): boolean {
  return a.owner.toLowerCase() === b.owner.toLowerCase() && a.name.toLowerCase() === b.name.toLowerCase();
}

/** Union of two ref lists without duplicates, first list first. */
export function mergeIssueRefs(a: readonly IssueRef[], b: readonly IssueRef[]): IssueRef[] {
  const seen = new Set<string>();
  const out: IssueRef[] = [];
  for (const r of [...a, ...b]) {
    const key = `${r.owner}/${r.name}#${r.number}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
  }
  return out;
}

// ------------------------------------------------------------------ tickets

const TICKET_RE = /\b([A-Z][A-Z0-9_]+)-(\d+)\b/g;

/** Jira/Linear-style keys in the given texts, minus look-alikes such as `SHA-256`. */
export function parseTicketKeys(texts: readonly string[]): string[] {
  const out: string[] = [];
  for (const text of texts) {
    for (const m of text.matchAll(TICKET_RE)) {
      if (NON_TICKET_PREFIXES.includes(m[1]!)) continue;
      const key = `${m[1]}-${m[2]}`;
      if (!out.includes(key)) out.push(key);
      if (out.length >= MAX_TICKETS) return out;
    }
  }
  return out;
}

// ------------------------------------------------------------------ doc links

const SAFE_PATH_RE = /^[A-Za-z0-9._@+-]+(?:\/[A-Za-z0-9._@+-]+)*$/;
const SAFE_REF_RE = /^[A-Za-z0-9._-]+$/;

/**
 * A repo-relative text-file path, or null. Rejects `..`, a leading `/`, `\`,
 * percent-encoding (so `%2e`/`%2f`), NUL and any extension outside
 * `DOC_EXTENSIONS`: the whitelist of characters makes the rejection list
 * redundant on purpose.
 */
export function validateDocPath(raw: string): string | null {
  let p = raw.trim();
  while (p.startsWith('./')) p = p.slice(2);
  if (p === '' || p.startsWith('/') || p.includes('\\') || p.includes('\0') || p.includes('..')) return null;
  if (!SAFE_PATH_RE.test(p)) return null;
  const lower = p.toLowerCase();
  if (!DOC_EXTENSIONS.some((ext) => lower.endsWith(ext))) return null;
  return p;
}

function encodeRef(ref: string): string {
  return ref.split('/').map(encodeURIComponent).join('/');
}

function docUrl(repo: RepoName, ref: string, path: string): string {
  return `https://github.com/${repo.owner}/${repo.name}/blob/${encodeRef(ref)}/${path}`;
}

function cleanTarget(raw: string): string {
  return raw.trim().replace(/^<|>$/g, '').replace(/[?#].*$/, '');
}

/**
 * Same-repo text docs linked from a PR body, plus the other URLs (recorded,
 * never fetched). Relative paths come from markdown links and backticked
 * tokens; absolute ones from `https://github.com/<owner>/<repo>/blob/<ref>/<path>`
 * when owner and repo match the PR's (case-insensitive). A ref equal to the PR
 * branch means the head SHA.
 */
export function parseDocLinks(
  rawBody: string,
  repo: RepoName,
  branch: string,
): { docs: DocLink[]; external: string[] } {
  const body = rawBody.slice(0, MAX_RAW_BODY_CHARS);
  const docs: DocLink[] = [];
  const external: string[] = [];
  const addDoc = (path: string | null, ref: string): void => {
    if (!path || docs.length >= MAX_DOCS) return;
    if (docs.some((d) => d.path === path && d.ref === ref)) return;
    docs.push({ path, ref, url: docUrl(repo, ref === 'head' ? branch : ref, path) });
  };
  const addExternal = (url: string): void => {
    const label = url.slice(0, MAX_EXTERNAL_LABEL_CHARS);
    if (external.length < MAX_EXTERNAL_LINKS && !external.includes(label)) external.push(label);
  };

  const handleUrl = (raw: string): void => {
    let u: URL;
    try {
      u = new URL(raw);
    } catch {
      return;
    }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return;
    if (u.protocol === 'https:' && u.hostname.toLowerCase() === 'github.com') {
      // `new URL` resolves `%2e%2e` and `..`; judge the raw text instead.
      if (/%2e|%2f|%5c|%00|\\|\.\./i.test(raw)) {
        addExternal(raw);
        return;
      }
      const parts = u.pathname.split('/').filter((x, i) => i > 0 || x !== '');
      const [owner, name, kind, ...rest] = parts;
      if (owner && name && sameRepo({ owner, name }, repo) && kind === 'blob' && rest.length >= 2) {
        const joined = rest.join('/');
        const branchPrefix = `${branch}/`;
        if (branch && joined.startsWith(branchPrefix)) {
          addDoc(validateDocPath(joined.slice(branchPrefix.length)), 'head');
          return;
        }
        const ref = rest[0]!;
        if (SAFE_REF_RE.test(ref)) addDoc(validateDocPath(rest.slice(1).join('/')), ref);
        return;
      }
      if (kind === 'issues') return; // handled as an issue reference
    }
    addExternal(raw);
  };

  // Markdown links: [text](target)
  // Quantifiers are bounded so a run of `[` cannot make this quadratic.
  for (const m of body.matchAll(/\[[^\]\n]{0,300}\]\(([^)\s]{1,500})(?:\s+"[^"\n]{0,300}")?\)/g)) {
    const target = m[1]!;
    if (/^[a-z][a-z0-9+.-]*:/i.test(target)) {
      if (/^https?:/i.test(target)) handleUrl(target);
    } else if (!target.startsWith('#')) {
      addDoc(validateDocPath(cleanTarget(target)), 'head');
    }
  }
  // Bare URLs
  for (const m of body.matchAll(/https?:\/\/[^\s<>()[\]`"']+/gi)) handleUrl(m[0].replace(/[.,;:!?]+$/, ''));
  // Backticked paths
  for (const m of body.matchAll(/`([^`\s]+)`/g)) addDoc(validateDocPath(cleanTarget(m[1]!)), 'head');

  return { docs, external };
}

// ------------------------------------------------------------------ sources

export function gatheredSource(
  kind: IntentSourceKind,
  label: string,
  text: string,
  extra: Partial<IntentSource> = {},
): GatheredSource {
  return {
    source: { kind, label, url: null, ref: null, fetched: true, chars: text.length, note: null, ...extra },
    text,
  };
}

function byCommitOrder(
  a: PullInput['commits'][number],
  b: PullInput['commits'][number],
): number {
  const ta = a.committed_at ?? '';
  const tb = b.committed_at ?? '';
  return ta === tb ? a.sha.localeCompare(b.sha) : ta.localeCompare(tb);
}

/**
 * The sources that come from the stored PR: title, body, branch, commits and
 * changed paths. Ordered deterministically so the input hash is stable.
 */
export function baseSources(pull: PullInput): GatheredSource[] {
  const out: GatheredSource[] = [gatheredSource('pr_title', 'Title', pull.title.slice(0, MAX_TITLE_CHARS))];
  const body = stripBodyNoise(pull.body ?? '').slice(0, MAX_BODY_CHARS);
  if (body) out.push(gatheredSource('pr_body', 'Description', body));
  const branch = pull.branch.trim().slice(0, MAX_BRANCH_CHARS);
  if (branch) out.push(gatheredSource('branch', 'Branch', branch));
  const commits = [...pull.commits].sort(byCommitOrder).slice(0, MAX_COMMITS);
  if (commits.length > 0) {
    const text = commits
      .map((c) => `- ${c.message.split('\n')[0]!.slice(0, MAX_COMMIT_CHARS)}`)
      .join('\n');
    out.push(gatheredSource('commits', `Commits (${commits.length})`, text));
  }
  if (pull.files.length > 0) {
    const files = [...pull.files].sort((a, b) => a.path.localeCompare(b.path));
    const adds = files.reduce((n, f) => n + f.additions, 0);
    const dels = files.reduce((n, f) => n + f.deletions, 0);
    const lines = files.slice(0, MAX_PATHS).map((f) => `${f.path} (+${f.additions}/-${f.deletions})`);
    const totals = `${files.length} files changed, +${adds}/-${dels}`;
    out.push(gatheredSource('paths', `Changed paths (${files.length})`, `${totals}\n${lines.join('\n')}`));
  }
  return out;
}

/** Cut order when the input is over budget: indirect data first, then issues, then docs. */
const CUT_ORDER: IntentSourceKind[] = ['paths', 'commits', 'issue', 'doc'];

/**
 * Trims sources to `budget` characters of prompt text. Title and body head are
 * never cut. Returns copies; a source cut to nothing is dropped from the prompt
 * but stays recorded (empty text, a note).
 */
export function fitToBudget(items: readonly GatheredSource[], budget: number): GatheredSource[] {
  const out = items.map((i) => ({ source: { ...i.source }, text: i.text }));
  let total = out.reduce((n, i) => n + i.text.length, 0);
  for (const kind of CUT_ORDER) {
    for (let idx = out.length - 1; idx >= 0 && total > budget; idx--) {
      const item = out[idx]!;
      if (item.source.kind !== kind || item.text === '') continue;
      const keep = Math.max(0, item.text.length - (total - budget));
      total -= item.text.length - keep;
      item.text = item.text.slice(0, keep);
      item.source.chars = item.text.length;
      item.source.note = item.source.note ? `${item.source.note}; truncated` : 'truncated to fit the input budget';
    }
  }
  return out;
}

// ------------------------------------------------------------------ prompt

/** Order and trusted heading of each prompt block; `external_link` never reaches the model. */
const PROMPT_BLOCKS: { kind: IntentSourceKind; heading: string; fence: string }[] = [
  { kind: 'doc', heading: 'Linked plan/spec documents', fence: 'pr-doc' },
  { kind: 'issue', heading: 'Linked issues', fence: 'pr-issue' },
  { kind: 'pr_body', heading: 'Pull request description', fence: 'pr-body' },
  { kind: 'pr_title', heading: 'Pull request title', fence: 'pr-title' },
  { kind: 'branch', heading: 'Branch name', fence: 'pr-branch' },
  { kind: 'commits', heading: 'Commit messages', fence: 'pr-commits' },
  { kind: 'paths', heading: 'Changed paths and stats', fence: 'pr-paths' },
  { kind: 'ticket', heading: 'Ticket keys (content unavailable)', fence: 'pr-tickets' },
];

/**
 * The classification chat: constant system prompt, then one fenced block per
 * source. A source's own label (a path, an issue title) is author-controlled,
 * so it goes inside the fence with the text; the headings are trusted constants.
 */
export function renderClassificationMessages(items: readonly GatheredSource[]): ChatMessage[] {
  const sections: string[] = [];
  for (const block of PROMPT_BLOCKS) {
    for (const item of items) {
      if (item.source.kind !== block.kind || item.text.trim() === '') continue;
      const labelled = block.kind === 'doc' || block.kind === 'issue' ? `${item.source.label}\n\n${item.text}` : item.text;
      sections.push(`## ${block.heading}\n${wrapUntrusted(block.fence, labelled)}`);
    }
  }
  return [
    { role: 'system', content: INTENT_SYSTEM_PROMPT },
    { role: 'user', content: `${sections.join('\n\n')}\n\nReturn the intent as JSON.` },
  ];
}

// ------------------------------------------------------------------ result

/**
 * Trust level from what was actually found, never from the model: `explicit`
 * needs a fetched doc or an issue with a body; `inferred` a real description;
 * otherwise `weak`. The model can only downgrade (`unclear`).
 */
export function deriveConfidence(items: readonly GatheredSource[], unclear: boolean): IntentConfidence {
  if (unclear) return 'weak';
  const explicit = items.some(
    (i) => (i.source.kind === 'doc' || i.source.kind === 'issue') && i.source.fetched && i.text.trim() !== '',
  );
  if (explicit) return 'explicit';
  const body = items.find((i) => i.source.kind === 'pr_body');
  if (body && body.text.trim().length >= MIN_BODY_CHARS) return 'inferred';
  return 'weak';
}

const STAT_SUFFIX = / \(\+\d{1,9}\/-\d{1,9}\)$/;

/**
 * Keeps risk areas that cite a path the PR really changes: capped, deduped
 * (kind + label, first wins), model order preserved.
 */
function clampRiskAreas(items: readonly IntentRiskArea[], changedPaths: ReadonlySet<string>): IntentRiskArea[] {
  const out: IntentRiskArea[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const label = item.label.trim().slice(0, MAX_RISK_LABEL_CHARS);
    if (label === '') continue;
    const paths = [
      ...new Set(
        item.paths
          .map((p) => p.slice(0, MAX_RISK_PATH_RAW_CHARS).trim().replace(STAT_SUFFIX, ''))
          .filter((p) => changedPaths.has(p)),
      ),
    ].slice(0, MAX_RISK_PATHS);
    if (paths.length === 0) continue;
    const key = `${item.kind}|${label.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ kind: item.kind, label, paths });
    if (out.length >= MAX_RISK_AREAS) break;
  }
  return out;
}

/** Bounds the model's answer; the contract itself has none (strict json_schema). */
export function clampClassification(
  out: IntentClassification,
  changedPaths: ReadonlySet<string>,
): IntentClassification {
  const list = (xs: readonly string[]): string[] =>
    xs
      .map((x) => x.trim().slice(0, MAX_SCOPE_ITEM_CHARS))
      .filter((x) => x !== '')
      .slice(0, MAX_SCOPE_ITEMS);
  return {
    intent: out.intent.trim().slice(0, MAX_INTENT_TEXT),
    in_scope: list(out.in_scope),
    out_of_scope: list(out.out_of_scope),
    change_type: out.change_type,
    unclear: out.unclear,
    risk_areas: clampRiskAreas(out.risk_areas, changedPaths),
  };
}

/** Advisory freshness: the PR head moved, or the PR was updated after the record. */
export function isStale(
  record: { head_sha: string | null; created_at: string },
  pull: { headSha: string; updatedAt: Date | null },
): boolean {
  if (record.head_sha !== pull.headSha) return true;
  return pull.updatedAt !== null && pull.updatedAt.getTime() > Date.parse(record.created_at);
}
