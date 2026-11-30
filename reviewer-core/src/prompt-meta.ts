/**
 * Content-free metadata about an assembled prompt (for safe observability).
 *
 * Every string field is a member of a CLOSED union — never text derived from
 * the diff, PR body, specs, skills or any other external input. Sizes are
 * exact character counts of what was actually rendered into the messages.
 *
 * Size accounting: `chars` of a section is the full rendered text of that
 * section (heading + untrusted wrapper + body). Joiners between sections
 * ("\n\n") are NOT part of any section; they are summed in `separatorChars`,
 * so  sum(sections.chars) + separatorChars === systemChars + userChars
 * === promptChars.
 */

export type PromptSectionName =
  | 'system'
  | 'injection_guard'
  | 'task'
  | 'pr_description'
  | 'derived_intent'
  | 'skills'
  | 'memory'
  | 'repo_map'
  | 'project_context'
  | 'callers'
  | 'diff';

export type PromptSectionSource =
  | 'agent_config'
  | 'builtin'
  | 'pull_request'
  | 'derived'
  | 'skill_library'
  | 'memory_store'
  | 'repo_index'
  | 'spec_docs';

export type PromptSectionStatus = 'included' | 'skipped' | 'truncated';
export type PromptSectionReason = 'empty' | 'max_chars';
export type PromptMessageRole = 'system' | 'user';

export interface PromptSectionMeta {
  name: PromptSectionName;
  source: PromptSectionSource;
  role: PromptMessageRole;
  /** 1-based position in the final prompt; null when the section is skipped. */
  order: number | null;
  chars: number;
  status: PromptSectionStatus;
  reason?: PromptSectionReason;
}

export interface PromptMeta {
  systemChars: number;
  userChars: number;
  /** systemChars + userChars — every text message actually sent. */
  promptChars: number;
  /** Total length of the "\n\n" joiners between sections. */
  separatorChars: number;
  /** Rendered sections in final order, followed by skipped optional ones. */
  sections: PromptSectionMeta[];
}

/** Which engine phase issued the LLM request this prompt was built for. */
export type PromptPhase = 'review' | 'map';

/** Emitted right before the LLM request that uses this prompt. */
export interface PromptBuiltEvent {
  phase: PromptPhase;
  /** 0-based chunk index (always 0 for single-pass). */
  chunkIndex: number;
  /** The exact model id passed to the LLM request. */
  model: string;
  /** Wall-clock time spent assembling the prompt. */
  durationMs: number;
  meta: PromptMeta;
}
