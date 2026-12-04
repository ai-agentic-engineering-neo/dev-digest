import type { ConventionDraft } from '@devdigest/shared';

/**
 * Pure rules of the conventions extractor: which files are sampled, how they
 * are shown to the model, and how a proposed convention is proven against them.
 */

/** Ranked source files sampled from repo-intel (tests/configs/migrations excluded there). */
export const SAMPLE_COUNT = 12;

/** Most conventions kept from one scan (after verification). */
export const MAX_CANDIDATES = 15;

/** Each file is cut to this many characters before it reaches the prompt. */
export const MAX_FILE_CHARS = 8_000;

/** A snippet shorter than this (after whitespace normalisation) proves nothing. */
export const MIN_SNIPPET_CHARS = 10;

/** Repo-level config files that state conventions explicitly; read when present. */
export const CONFIG_CANDIDATES: readonly string[] = [
  'tsconfig.json',
  '.eslintrc',
  '.eslintrc.json',
  '.eslintrc.js',
  '.eslintrc.cjs',
  'eslint.config.js',
  'eslint.config.mjs',
  'eslint.config.cjs',
  '.prettierrc',
  '.prettierrc.json',
  '.prettierrc.js',
  'prettier.config.js',
  '.editorconfig',
];

/** A repo file as shown to the model. */
export interface SampledFile {
  path: string;
  content: string;
}

export function truncateFile(content: string, max = MAX_FILE_CHARS): string {
  return content.length <= max ? content : content.slice(0, max);
}

/** Collapse every whitespace run to one space and trim: quotes survive re-indentation. */
export function normalizeWs(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** True when `snippet` really occurs in `content`, ignoring whitespace differences. */
export function snippetInFile(snippet: string, content: string): boolean {
  const needle = normalizeWs(snippet);
  if (needle.length < MIN_SNIPPET_CHARS) return false;
  return normalizeWs(content).includes(needle);
}

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
}

/**
 * Keep only conventions backed by evidence: the evidence file must be one of
 * the files shown to the model (never a path it made up) and the snippet must
 * occur in it. Also trims text, clamps confidence, drops duplicate rules, and
 * returns the strongest first, capped at MAX_CANDIDATES.
 */
export function verifyCandidates(
  drafts: readonly ConventionDraft[],
  files: readonly SampledFile[],
): ConventionDraft[] {
  const byPath = new Map(files.map((f) => [f.path, f.content]));
  const seenRules = new Set<string>();
  const kept: ConventionDraft[] = [];
  for (const d of drafts) {
    const rule = d.rule.trim();
    const path = d.evidence_path.trim();
    const content = byPath.get(path);
    if (!rule || content === undefined) continue;
    if (!snippetInFile(d.evidence_snippet, content)) continue;
    const key = normalizeWs(rule).toLowerCase();
    if (seenRules.has(key)) continue;
    seenRules.add(key);
    kept.push({
      rule,
      evidence_path: path,
      evidence_snippet: d.evidence_snippet.replace(/^\n+|\s+$/g, ''),
      confidence: clamp01(d.confidence),
    });
  }
  return kept.sort((a, b) => b.confidence - a.confidence).slice(0, MAX_CANDIDATES);
}

/** Strip anything that could close the untrusted-data delimiter. */
function wrapFile(file: SampledFile): string {
  const safe = file.content.replaceAll('</untrusted>', '<\\/untrusted>');
  return `<untrusted source="${file.path}">\n${safe}\n</untrusted>`;
}

/** The user message: every sampled file, wrapped as untrusted data. */
export function buildUserMessage(repoName: string, files: readonly SampledFile[]): string {
  const blocks = files.map((f) => `### File: ${f.path}\n${wrapFile(f)}`);
  return [
    `Repository: ${repoName}`,
    `Files (${files.length}):`,
    ...blocks,
  ].join('\n\n');
}
