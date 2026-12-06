/**
 * Structured prompt-assembly logging for the intent extractor.
 *
 * Safe by construction:
 *  - never logs PR body content, plan/spec text, patch bodies, linked-issue body,
 *    API keys, or any secret
 *  - only counts, source labels, and (in verbose mode) short content hashes
 *  - previews are allowed ONLY for already-public sections (pr_title, commit-msg headers)
 *
 * Verbose mode is LOCAL-ONLY: set `DEVDIGEST_PROMPT_LOG_VERBOSE=1` in a developer shell
 * to enable content hashes and previews. Never set this in shared / production env.
 */
import { createHash } from 'node:crypto';

/** Section names whose first few chars are safe to preview (public-ish content). */
const PREVIEW_ALLOWED = new Set(['pr_title', 'commit_messages_header']);
const PREVIEW_CHARS = 60;

/** Per-section log entry — all fields safe to emit to server logs. */
export interface PromptSectionMeta {
  /** Stable section identifier; matches `prompt_components` keys where applicable. */
  name: string;
  /** Where the content came from (e.g. "pull.title", "parsed:## Plan", "linked_issue:#482"). */
  source: string;
  /** Character count of the final rendered section (after capping + wrapping). */
  chars: number;
  /** True if the source content was truncated to a cap. */
  truncated: boolean;
  /** For list-style sections (commits, files): number of items included. */
  count?: number;
  /** sha256:8 of the section content — populated only in verbose mode (change-detection). */
  hash?: string;
  /** First 60 chars — only for PREVIEW_ALLOWED sections AND only in verbose mode. */
  preview?: string;
}

/** Structured payload for the `intent.prompt.assembled` log event. */
export interface AssembledPromptLog {
  correlation_id: string;
  model: string;
  provider: string;
  cache: 'miss' | 'hit' | 'recompute';
  sections: PromptSectionMeta[];
  total_chars: number;
  verbose: boolean;
}

/** Returns true only when `DEVDIGEST_PROMPT_LOG_VERBOSE=1`. Local-only toggle. */
export function isPromptLogVerbose(): boolean {
  return process.env.DEVDIGEST_PROMPT_LOG_VERBOSE === '1';
}

/** sha256:8 of content — a stable fingerprint to diff section content across runs. */
export function hashSection(content: string): string {
  return createHash('sha256').update(content).digest('hex').slice(0, 8);
}

/** Returns a 60-char preview ONLY for allowlisted section names; otherwise undefined. */
export function previewSection(name: string, content: string): string | undefined {
  if (!PREVIEW_ALLOWED.has(name)) return undefined;
  return content.slice(0, PREVIEW_CHARS).replace(/\s+/g, ' ');
}

/**
 * Build a section-metadata record from raw content.
 * In verbose mode, attaches a hash and (if the name is allowlisted) a preview.
 */
export function makeSectionMeta(
  name: string,
  source: string,
  content: string,
  opts: { truncated?: boolean; count?: number } = {},
): PromptSectionMeta {
  const verbose = isPromptLogVerbose();
  const meta: PromptSectionMeta = {
    name,
    source,
    chars: content.length,
    truncated: opts.truncated ?? false,
    ...(opts.count !== undefined ? { count: opts.count } : {}),
  };
  if (verbose) {
    meta.hash = hashSection(content);
    const preview = previewSection(name, content);
    if (preview !== undefined) meta.preview = preview;
  }
  return meta;
}
