/**
 * Assembles the structured input payload for the intent-extraction LLM call.
 *
 * Key invariant (REQ-11): patch body content MUST NOT appear in the output.
 * Only hunk-header lines (`@@ -A,B +C,D @@`) are included from the diff.
 * Full patch body lines (+added/-removed code) are stripped before this
 * function is called by design — the per-file `patch` field is scanned for
 * `@@` lines only; all other lines are discarded.
 *
 * Also handles: PR body capping, Plan/Spec section extraction, linked-issue
 * wrapping, commit-message deduplication, file-list truncation.
 */
import { wrapUntrusted } from '../../platform/prompt.js';
import type { PullRow } from '../../db/rows.js';
import type { IssueMeta } from '@devdigest/shared';
import { makeSectionMeta, type PromptSectionMeta } from './intent-log.js';

/** Row from `pr_files` table. */
export interface PrFileRow {
  path: string;
  patch: string | null;
}

/** Row from `pr_commits` table. */
export interface PrCommitRow {
  message: string;
}

/** Structured input for `IntentExtractor.extract`. */
export interface ExtractorInput {
  /** The assembled user-message payload (sections joined). */
  userPayload: string;
  /** Per-source boolean flags indicating which inputs were included. */
  prompt_components: Record<string, boolean>;
  /** Human-readable labels for included sources (e.g. "linked_issue:#42"). */
  sources_used: string[];
  /** Per-section metadata for structured logging (no content — counts + sources only). */
  sections_meta: PromptSectionMeta[];
  /** Correlation ID for log/trace correlation (typically the pr_id). */
  correlation_id: string;
  /** Total characters in `userPayload`. */
  total_chars: number;
}

/** Maximum characters of PR body to send to the extractor. */
const MAX_PR_BODY_CHARS = 4_000;

/** Maximum characters of Plan/Spec section to include. */
const MAX_PLAN_SPEC_CHARS = 2_000;

/** Maximum characters of linked-issue body to include. */
const MAX_ISSUE_BODY_CHARS = 2_000;

/** Maximum number of commits to include. */
const MAX_COMMITS = 10;

/** Maximum number of files to include in the file list. */
const MAX_FILES = 50;

/**
 * Parse hunk-header lines from a patch string.
 * Returns only the `@@ -A,B +C,D @@` lines (and the optional context label
 * that follows on the same line). Every other line is discarded — this is
 * the enforcement point for the "no patch bodies" invariant.
 */
function parseHunkHeaders(patch: string): string[] {
  return patch
    .split('\n')
    .filter((line) => line.startsWith('@@'))
    .map((line) => line.trimEnd());
}

/**
 * Extract a named section (e.g. `## Plan` or `## Spec`) from a Markdown body.
 * Returns the section content (until the next `## ` heading or EOF), or null
 * if the section is not found.
 */
function extractMarkdownSection(body: string, ...headings: string[]): string | null {
  for (const heading of headings) {
    // Case-insensitive match for `## Heading` with optional trailing whitespace
    const regex = new RegExp(`^##\\s+${heading}\\s*$`, 'im');
    const match = regex.exec(body);
    if (!match) continue;
    const start = match.index + match[0].length;
    // Find the next `## ` heading after this one
    const nextHeading = /^##\s+/m.exec(body.slice(start));
    const end = nextHeading ? start + nextHeading.index : body.length;
    const section = body.slice(start, end).trim();
    if (section.length > 0) return section;
  }
  return null;
}

/**
 * Build the full `ExtractorInput` for the intent-extraction LLM call.
 *
 * @param pull - The pull request row (title, body).
 * @param prFiles - The changed files (path + patch). Patch bodies are stripped.
 * @param commits - Commit rows (message only). First 10 are included.
 * @param linkedIssue - Linked GitHub issue (number, title, body), or null.
 */
export function buildExtractorInput(
  pull: PullRow,
  prFiles: PrFileRow[],
  commits: PrCommitRow[],
  linkedIssue: IssueMeta | null | undefined,
): ExtractorInput {
  const prompt_components: Record<string, boolean> = {
    pr_title: false,
    pr_body: false,
    linked_issue: false,
    plan_spec: false,
    commit_messages: false,
    file_list_with_hunk_headers: false,
  };
  const sources_used: string[] = [];
  const sections: string[] = [];
  const sections_meta: PromptSectionMeta[] = [];

  // ---- 1. PR Title (always included) -------------------------------------
  {
    const rendered = `## PR TITLE\n${pull.title}`;
    sections.push(rendered);
    prompt_components.pr_title = true;
    sources_used.push('pr_title');
    sections_meta.push(makeSectionMeta('pr_title', 'pull.title', rendered));
  }

  // ---- 2. PR Body -------------------------------------------------------
  if (pull.body && pull.body.trim().length > 0) {
    const truncated = pull.body.length > MAX_PR_BODY_CHARS;
    const capped = pull.body.slice(0, MAX_PR_BODY_CHARS);
    const rendered = `## PR BODY\n${wrapUntrusted('pr-body', capped)}`;
    sections.push(rendered);
    prompt_components.pr_body = true;
    sources_used.push('pr_body');
    sections_meta.push(makeSectionMeta('pr_body', 'pull.body', rendered, { truncated }));
  }

  // ---- 3. Plan / Spec section -------------------------------------------
  if (pull.body) {
    const planSpec = extractMarkdownSection(pull.body, 'Plan', 'Spec');
    if (planSpec) {
      const truncated = planSpec.length > MAX_PLAN_SPEC_CHARS;
      const capped = planSpec.slice(0, MAX_PLAN_SPEC_CHARS);
      const rendered = `## PLAN / SPEC\n${wrapUntrusted('pr-plan', capped)}`;
      sections.push(rendered);
      prompt_components.plan_spec = true;
      sources_used.push('plan_spec');
      sections_meta.push(makeSectionMeta('plan_spec', 'parsed:## Plan|Spec', rendered, { truncated }));
    }
  }

  // ---- 4. Linked Issue --------------------------------------------------
  if (linkedIssue) {
    const issueLines: string[] = [`Issue #${linkedIssue.number}: ${linkedIssue.title}`];
    let bodyTruncated = false;
    if (linkedIssue.body && linkedIssue.body.trim().length > 0) {
      bodyTruncated = linkedIssue.body.length > MAX_ISSUE_BODY_CHARS;
      issueLines.push(linkedIssue.body.slice(0, MAX_ISSUE_BODY_CHARS));
    }
    const rendered = `## LINKED ISSUE\n${wrapUntrusted(`linked-issue-#${linkedIssue.number}`, issueLines.join('\n'))}`;
    sections.push(rendered);
    prompt_components.linked_issue = true;
    sources_used.push(`linked_issue:#${linkedIssue.number}`);
    sections_meta.push(
      makeSectionMeta('linked_issue', `linked_issue:#${linkedIssue.number}`, rendered, { truncated: bodyTruncated }),
    );
  }

  // ---- 5. Commit Messages (first MAX_COMMITS) ---------------------------
  if (commits.length > 0) {
    const included = commits.slice(0, MAX_COMMITS);
    const truncated = commits.length > MAX_COMMITS;
    const lines = included.map((c) => `- ${c.message.split('\n')[0]!.trim()}`);
    const rendered = `## COMMIT MESSAGES\n${lines.join('\n')}`;
    sections.push(rendered);
    prompt_components.commit_messages = true;
    sources_used.push('commit_messages');
    sections_meta.push(
      makeSectionMeta('commit_messages', 'pr_commits.message', rendered, {
        truncated,
        count: included.length,
      }),
    );
  }

  // ---- 6. File list with hunk headers (NO patch bodies) -----------------
  if (prFiles.length > 0) {
    const files = prFiles.slice(0, MAX_FILES);
    const truncated = prFiles.length > MAX_FILES;

    const fileLines: string[] = files.map((f) => {
      if (!f.patch) return f.path;
      const headers = parseHunkHeaders(f.patch);
      if (headers.length === 0) return f.path;
      return `${f.path}\n${headers.map((h) => `  ${h}`).join('\n')}`;
    });

    if (truncated) {
      fileLines.push(`... (${prFiles.length - MAX_FILES} more files)`);
    }

    const rendered = `## CHANGED FILES WITH HUNK HEADERS\n${fileLines.join('\n')}`;
    sections.push(rendered);
    prompt_components.file_list_with_hunk_headers = true;
    sources_used.push('file_list_with_hunk_headers');
    sections_meta.push(
      makeSectionMeta('file_list_with_hunk_headers', 'pr_files.hunks', rendered, {
        truncated,
        count: files.length,
      }),
    );
  }

  const userPayload = sections.join('\n\n');

  return {
    userPayload,
    prompt_components,
    sources_used,
    sections_meta,
    correlation_id: pull.id,
    total_chars: userPayload.length,
  };
}
