import type {
  ChatMessage,
  IntentConfidence,
  IntentRiskArea,
  IntentSource,
  PrIntentRecord,
} from '@devdigest/shared';
import { wrapUntrusted } from '@devdigest/reviewer-core';
import {
  CEILING_HIGH,
  CEILING_LOW,
  CEILING_MEDIUM,
  LEVEL_HIGH,
  LEVEL_MEDIUM,
  MANIFEST_FILES,
  MAX_COMMITS,
  MAX_INTENT_CHARS,
  MAX_ISSUES,
  MAX_ITEM_CHARS,
  MAX_MANIFEST_LINES,
  MAX_PATHS,
  MAX_RISK_AREAS,
  MAX_SCOPE_ITEMS,
  MAX_SPECS,
  MAX_UNTRUSTED_CHARS,
  MIN_DESCRIPTION_CHARS,
  NOT_JIRA_PREFIXES,
  SYSTEM_PROMPT,
} from './constants.js';
import type { IntentDerivation } from './constants.js';
import type {
  IntentFile,
  IntentPullContext,
  IntentReferences,
  SourceText,
  StoredIntent,
} from './types.js';

/** Pure helpers for the intent module (references, confidence, prompt, DTO). No I/O. */

// ---------------------------------------------------------------- text utils

/** Cap a text to `max` chars; reports whether it was cut. */
export function capText(text: string, max: number): { text: string; truncated: boolean } {
  return text.length > max ? { text: text.slice(0, max), truncated: true } : { text, truncated: false };
}

/**
 * The PR body without HTML comments and empty template scaffolding (headings,
 * unchecked/checked boxes with no text, horizontal rules). Returns null when
 * fewer than MIN_DESCRIPTION_CHARS meaningful characters remain.
 */
export function meaningfulDescription(body: string | null | undefined): string | null {
  if (!body) return null;
  const cleaned = body
    .replace(/<!--[\s\S]*?-->/g, '')
    .split('\n')
    .filter((line) => {
      const l = line.trim();
      if (!l) return false;
      if (/^#{1,6}\s*[^\n]*$/.test(l) && l.replace(/^#+/, '').trim().length <= 40) return false;
      if (/^[-*]\s*\[[ xX]?\]\s*$/.test(l)) return false;
      if (/^([-*_]\s*){3,}$/.test(l)) return false;
      return true;
    })
    .join('\n')
    .trim();
  const meaningful = cleaned.replace(/[^\p{L}\p{N}]/gu, '').length;
  return meaningful >= MIN_DESCRIPTION_CHARS ? cleaned : null;
}

/** A repo-relative path safe to read: no absolute, `..`/`.` segment, scheme, backslash or NUL. */
export function isSafeRepoPath(path: string): boolean {
  if (path.length === 0 || path.length > 512) return false;
  if (path.startsWith('/') || path.startsWith('-')) return false;
  if (/[\\\0:]/.test(path)) return false;
  return path.split('/').every((seg) => seg.length > 0 && seg !== '.' && seg !== '..');
}

/** 32-bit FNV-1a, hex. Cache key, not a security primitive. */
export function fnv1a(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export function inputsHash(input: {
  title: string;
  body: string | null;
  branch: string;
  headSha: string;
  model: string;
  refs: IntentReferences;
}): string {
  return fnv1a(
    JSON.stringify([
      input.title,
      input.body ?? '',
      input.branch,
      input.headSha,
      input.model,
      input.refs.issues,
      input.refs.specs.map((s) => s.path),
      input.refs.notFetched.map((s) => s.ref),
    ]),
  );
}

// ---------------------------------------------------------------- references

const URL_RE = /https?:\/\/[^\s<>()[\]"'`]+/gi;
const KEYWORD_RE = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+(?:([\w.-]+)\/([\w.-]+))?#(\d{1,6})\b/gi;
const CROSS_REPO_RE = /\b([\w.-]+)\/([\w.-]+)#(\d{1,6})\b/g;
// Bare `#N`: not part of a word/path/entity (`&#123;`), not a hex colour
// (`#fff`, `#a1b2c3` fail `\b` after digits), 1–5 digits, not followed by `;`.
const BARE_RE = /(?<![\w&/#])#(\d{1,5})\b(?!;)/g;
const JIRA_RE = /\b([A-Z][A-Z0-9]{1,9})-(\d{1,6})\b/g;
const SPEC_PATH_RE =
  /(?:^|[\s(["'`])((?:\.\/)?[\w.-]+(?:\/[\w.-]+)*\.(?:md|mdx|txt|adoc))(?=$|[\s)\]"'`,.:;!?])/gim;

function trimUrl(url: string): string {
  return url.replace(/[.,;:!?]+$/, '');
}

function shortUrl(url: string): string {
  const noScheme = url.replace(/^https?:\/\//i, '');
  return noScheme.length > 80 ? `${noScheme.slice(0, 79)}…` : noScheme;
}

function specKind(path: string): 'spec' | 'plan' {
  return /plan/i.test(path) ? 'plan' : 'spec';
}

/**
 * Find issue, spec/plan and recorded-only references in the PR text. Pure.
 * Same-repo issues: keyword refs first, then issue URLs, then bare `#N`; own
 * PR number excluded; max MAX_ISSUES. Specs: repo paths or same-repo blob URLs;
 * unsafe paths dropped; max MAX_SPECS. External URLs, cross-repo issues and
 * Jira keys are only recorded (`not_fetched`).
 */
export function extractReferences(input: {
  title: string;
  branch: string;
  body: string | null;
  owner: string;
  name: string;
  prNumber: number;
}): IntentReferences {
  const ownFull = `${input.owner}/${input.name}`.toLowerCase();
  const isOwn = (o: string, r: string) => `${o}/${r}`.toLowerCase() === ownFull;
  const keyword: number[] = [];
  const fromUrls: number[] = [];
  const bare: number[] = [];
  const specs: { path: string; kind: 'spec' | 'plan' }[] = [];
  const notFetched: IntentSource[] = [];
  const seenNotFetched = new Set<string>();
  const recordOnly = (kind: IntentSource['kind'], ref: string, note: string) => {
    if (seenNotFetched.has(ref)) return;
    seenNotFetched.add(ref);
    notFetched.push({ kind, ref, status: 'not_fetched', note });
  };
  const addSpec = (raw: string) => {
    const path = raw.replace(/^\.\//, '');
    if (!isSafeRepoPath(path) || specs.some((s) => s.path === path)) return;
    specs.push({ path, kind: specKind(path) });
  };

  const text = `${input.title}\n${input.body ?? ''}`;

  // 1. URLs first; blank them out so paths/#N inside a URL aren't re-read.
  let rest = text.replace(URL_RE, (match) => {
    const url = trimUrl(match);
    const gh = url.match(/^https?:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)\/(.+)$/i);
    if (gh) {
      const [, o, r, tail] = gh as unknown as [string, string, string, string];
      if (isOwn(o, r)) {
        const issue = tail.match(/^(?:issues|pull)\/(\d+)/);
        if (issue) {
          fromUrls.push(Number(issue[1]));
          return ' ';
        }
        const blob = tail.match(/^blob\/[^/]+\/(.+?)(?:[?#].*)?$/);
        if (blob && /\.(?:md|mdx|txt|adoc)$/i.test(blob[1]!)) {
          addSpec(decodeURIComponent(blob[1]!));
          return ' ';
        }
      } else {
        recordOnly('issue', shortUrl(url), 'other repository');
        return ' ';
      }
    }
    recordOnly('spec', shortUrl(url), 'external link');
    return ' ';
  });

  // 2. Keyword refs (`closes #12`, `fixes o/r#3`).
  rest = rest.replace(KEYWORD_RE, (_m, o: string | undefined, r: string | undefined, n: string) => {
    if (o && r && !isOwn(o, r)) recordOnly('issue', `${o}/${r}#${n}`, 'other repository');
    else keyword.push(Number(n));
    return ' ';
  });

  // 3. Cross-repo `o/r#N` (same repo → a normal issue ref).
  rest = rest.replace(CROSS_REPO_RE, (_m, o: string, r: string, n: string) => {
    if (isOwn(o, r)) bare.push(Number(n));
    else recordOnly('issue', `${o}/${r}#${n}`, 'other repository');
    return ' ';
  });

  // 4. Bare `#N`.
  for (const m of rest.matchAll(BARE_RE)) bare.push(Number(m[1]));

  // 5. Spec / plan paths.
  for (const m of rest.matchAll(SPEC_PATH_RE)) addSpec(m[1]!);

  // 6. Jira keys in title, branch and body.
  for (const m of `${input.title}\n${input.branch}\n${rest}`.matchAll(JIRA_RE)) {
    if (NOT_JIRA_PREFIXES.has(m[1]!)) continue;
    recordOnly('issue', `${m[1]}-${m[2]}`, 'Jira');
  }

  const issues: number[] = [];
  for (const n of [...keyword, ...fromUrls, ...bare]) {
    if (n <= 0 || n === input.prNumber || issues.includes(n)) continue;
    issues.push(n);
    if (issues.length >= MAX_ISSUES) break;
  }
  return { issues, specs: specs.slice(0, MAX_SPECS), notFetched };
}

// ---------------------------------------------------------------- diff utils

/** Added lines (`+…`, not the `+++` header) of a unified-diff patch. */
export function addedLines(patch: string | null | undefined): string[] {
  if (!patch) return [];
  return patch
    .split('\n')
    .filter((l) => l.startsWith('+') && !l.startsWith('+++'))
    .map((l) => l.slice(1));
}

/** Added lines of dependency manifests, prefixed by file, capped. */
export function manifestAdditions(files: IntentFile[]): string[] {
  const out: string[] = [];
  for (const f of files) {
    const base = f.path.split('/').pop() ?? f.path;
    if (!(MANIFEST_FILES as readonly string[]).includes(base)) continue;
    for (const line of addedLines(f.patch)) {
      if (line.trim()) out.push(`${f.path}: ${line.trim()}`);
      if (out.length >= MAX_MANIFEST_LINES) return out;
    }
  }
  return out;
}

// ---------------------------------------------------------------- confidence

/**
 * Evidence ceiling: a spec/plan/issue that was read → high; else a real
 * description → medium; else low. A spec/issue that was referenced but could
 * not be read caps the ceiling at medium (the strongest evidence is missing).
 */
export function evidenceCeiling(sources: IntentSource[]): number {
  const strong = (s: IntentSource) => s.kind === 'issue' || s.kind === 'spec' || s.kind === 'plan';
  const read = (s: IntentSource) => s.status === 'used' || s.status === 'truncated';
  let ceiling = CEILING_LOW;
  if (sources.some((s) => strong(s) && read(s))) ceiling = CEILING_HIGH;
  else if (sources.some((s) => s.kind === 'description' && read(s))) ceiling = CEILING_MEDIUM;
  if (sources.some((s) => strong(s) && s.status === 'unreachable')) {
    ceiling = Math.min(ceiling, CEILING_MEDIUM);
  }
  return ceiling;
}

export function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
}

/** Hybrid score: the model's self-assessment may only LOWER the evidence ceiling. */
export function confidenceScore(ceiling: number, selfConfidence: number): number {
  return Math.round(Math.min(ceiling, clamp01(selfConfidence)) * 100) / 100;
}

export function confidenceLevel(score: number): IntentConfidence {
  if (score >= LEVEL_HIGH) return 'high';
  if (score >= LEVEL_MEDIUM) return 'medium';
  return 'low';
}

// ---------------------------------------------------------------- prompt

/**
 * The classifier's messages. Every author-controlled text is wrapped as
 * untrusted (`<kind>:<ref>`); numbers (stats, counts) stay outside. The
 * untrusted total is capped at MAX_UNTRUSTED_CHARS, strongest sources first
 * (the caller passes `sources` in priority order).
 */
export function buildIntentMessages(ctx: IntentPullContext, sources: SourceText[]): ChatMessage[] {
  let budget = MAX_UNTRUSTED_CHARS;
  const blocks: string[] = [];
  for (const s of sources) {
    if (budget <= 0) break;
    const { text } = capText(s.text, budget);
    budget -= text.length;
    blocks.push(wrapUntrusted(`${s.kind}:${s.ref}`, text));
  }
  const additions = ctx.files.reduce((n, f) => n + f.additions, 0);
  const deletions = ctx.files.reduce((n, f) => n + f.deletions, 0);
  const stats = [
    `Pull request #${ctx.pull.number} in ${ctx.repo.fullName}`,
    `Changed files: ${ctx.files.length} (+${additions} / -${deletions})`,
    `Commits: ${ctx.commits.length}`,
  ].join('\n');
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: `${stats}\n\n${blocks.join('\n\n')}` },
  ];
}

/** Indirect evidence texts (always sent): branch, commit subjects, paths, manifests. */
export function indirectSources(ctx: IntentPullContext): SourceText[] {
  const out: SourceText[] = [{ kind: 'branch', ref: 'branch', text: ctx.pull.branch }];
  const subjects = ctx.commits
    .map((m) => m.split('\n')[0]!.trim())
    .filter(Boolean)
    .slice(0, MAX_COMMITS);
  if (subjects.length > 0) out.push({ kind: 'commits', ref: 'subjects', text: subjects.join('\n') });
  const paths = ctx.files.slice(0, MAX_PATHS).map((f) => `${f.path} (+${f.additions}/-${f.deletions})`);
  const manifests = manifestAdditions(ctx.files);
  if (paths.length > 0 || manifests.length > 0) {
    const text = [paths.join('\n'), manifests.length > 0 ? `Added dependency lines:\n${manifests.join('\n')}` : '']
      .filter(Boolean)
      .join('\n\n');
    out.push({ kind: 'files', ref: 'changed', text });
  }
  return out;
}

// ---------------------------------------------------------------- output

function cleanItem(s: string): string {
  return s.replace(/\s+/g, ' ').trim().slice(0, MAX_ITEM_CHARS);
}

function cleanList(items: string[], max: number): string[] {
  const out: string[] = [];
  for (const i of items.map(cleanItem)) {
    if (i && !out.some((o) => o.toLowerCase() === i.toLowerCase())) out.push(i);
    if (out.length >= max) break;
  }
  return out;
}

/** Trim, dedupe and cap the classifier's answer (output length is bounded). */
export function normalizeDerivation(out: IntentDerivation): {
  intent: string;
  inScope: string[];
  outOfScope: string[];
  riskAreas: IntentRiskArea[];
} {
  const risks: IntentRiskArea[] = [];
  for (const r of out.risk_areas) {
    const label = cleanItem(r.label);
    if (!label || risks.some((x) => x.label.toLowerCase() === label.toLowerCase())) continue;
    risks.push({ kind: cleanItem(r.kind).toLowerCase().slice(0, 30) || 'other', label });
    if (risks.length >= MAX_RISK_AREAS) break;
  }
  return {
    intent: out.intent.replace(/\s+/g, ' ').trim().slice(0, MAX_INTENT_CHARS),
    inScope: cleanList(out.in_scope, MAX_SCOPE_ITEMS),
    outOfScope: cleanList(out.out_of_scope, MAX_SCOPE_ITEMS),
    riskAreas: risks,
  };
}

/** Spec/plan paths that were actually read (for the run trace `specs_read`). */
export function specsRead(sources: IntentSource[]): string[] {
  return sources
    .filter((s) => (s.kind === 'spec' || s.kind === 'plan') && (s.status === 'used' || s.status === 'truncated'))
    .map((s) => s.ref);
}

/** Counts per status, for structured logs (no source bodies). */
export function sourceCounts(sources: IntentSource[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const s of sources) counts[s.status] = (counts[s.status] ?? 0) + 1;
  return counts;
}

/** One Live Log line listing every source and its status. */
export function describeSources(sources: IntentSource[]): string {
  return sources.map((s) => `${s.kind} ${s.ref} (${s.status})`).join(', ');
}

export function toIntentRecord(row: StoredIntent, currentHead: string | undefined): PrIntentRecord {
  return {
    pr_id: row.prId,
    intent: row.intent,
    in_scope: row.inScope,
    out_of_scope: row.outOfScope,
    risk_areas: row.riskAreas,
    confidence: row.confidence,
    confidence_score: row.confidenceScore,
    sources: row.sources,
    head_sha: row.headSha,
    stale: row.headSha != null && currentHead != null ? row.headSha !== currentHead : false,
    provider: row.provider,
    model: row.model,
    tokens_in: row.tokensIn,
    tokens_out: row.tokensOut,
    cost_usd: row.costUsd,
    derived_at: row.derivedAt.toISOString(),
  };
}
