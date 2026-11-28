import type { ConventionCategory } from '@devdigest/shared';
import { ConventionCategory as ConventionCategorySchema } from '@devdigest/shared';
import type { ConventionSample } from './samples.js';
import {
  CONFIDENCE_MAX,
  CONFIDENCE_MIN,
  MAX_OUTPUT_CANDIDATES,
  MAX_RULE_LENGTH,
  MAX_SNIPPET_LINES,
} from './constants.js';

/**
 * Shape of one candidate as the model returns it (spec Design → Extraction
 * flow, step 3): no `id`/`status` yet, and `category` is a bare string since
 * the model isn't trusted to stay inside the closed enum.
 */
export interface RawConventionCandidate {
  category: string;
  rule: string;
  evidence_path: string;
  evidence_snippet: string;
  confidence: number;
}

/**
 * One candidate after mechanical verification: `evidence_snippet` is the
 * real file content (never the model's text) and `evidence_start_line`/
 * `evidence_end_line` are the real 1-based line numbers. No `id`/`status` —
 * those are assigned by the caller (service/repository) on insert.
 */
export interface VerifiedCandidate {
  rule: string;
  category: ConventionCategory;
  evidence_path: string;
  evidence_snippet: string;
  evidence_start_line: number;
  evidence_end_line: number;
  confidence: number;
}

export interface VerifyConventionCandidatesResult {
  verified: VerifiedCandidate[];
  droppedCount: number;
}

function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/** Case/whitespace-insensitive normalisation of `rule`, used for dedup.
 *  Exported so `repository.ts`'s accepted-rule dedupe uses the exact same
 *  normalisation as this module's in-batch dedupe (review M8). */
export function normalizeRule(rule: string): string {
  return rule.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Caps a model-authored `rule` to `MAX_RULE_LENGTH` chars and collapses it to
 * a single line (review M2): the model's output is unbounded and this text
 * is persisted verbatim and later pasted un-fenced into a skill body that
 * reaches the review prompt, so it's truncated — never dropped/failed —
 * to match `UpdateConventionBody`'s existing user-edit cap.
 */
function capRule(rule: string): string {
  const singleLine = rule.replace(/\s+/g, ' ').trim();
  return singleLine.length > MAX_RULE_LENGTH ? singleLine.slice(0, MAX_RULE_LENGTH) : singleLine;
}

function trimEdgeBlankLines(lines: string[]): string[] {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start]?.trim() === '') start++;
  while (end > start && lines[end - 1]?.trim() === '') end--;
  return lines.slice(start, end);
}

interface ContiguousMatch {
  startLine: number;
  endLine: number;
  lines: string[];
}

/** Minimum alphanumeric characters a single matched line must contain to count as substantive. */
const MIN_SUBSTANTIVE_ALNUM_CHARS = 8;

/** Minimum number of non-punctuation-only lines required when no single line clears the alnum bar. */
const MIN_NON_PUNCTUATION_LINES = 2;

/**
 * Guards against trivially generic snippets (e.g. a lone `}` or `});`) that
 * would match almost any file and pass verification without actually
 * grounding the rule in anything (review I1): at least one matched line must
 * contain `MIN_SUBSTANTIVE_ALNUM_CHARS` alphanumeric characters, OR at least
 * `MIN_NON_PUNCTUATION_LINES` lines must not be pure punctuation/whitespace.
 */
function hasSubstance(lines: string[]): boolean {
  const alnumCounts = lines.map((line) => (line.match(/[a-zA-Z0-9]/g) ?? []).length);
  if (alnumCounts.some((count) => count >= MIN_SUBSTANTIVE_ALNUM_CHARS)) return true;

  const nonPunctuationLines = lines.filter((line) => /[a-zA-Z0-9]/.test(line)).length;
  return nonPunctuationLines >= MIN_NON_PUNCTUATION_LINES;
}

/**
 * Finds a contiguous run of lines in `fileContent` matching `snippet`,
 * comparing line-by-line after trimming each line and dropping blank lines
 * at the snippet's edges (spec Design → Extraction flow, step 4). Returns
 * the real file lines (untrimmed) and real 1-based line numbers on a match,
 * or `null` if the snippet is empty, too long, lacks substance (see
 * `hasSubstance`), or has no matching run.
 */
export function findContiguousMatch(
  fileContent: string,
  snippet: string,
  maxSnippetLines: number = MAX_SNIPPET_LINES,
): ContiguousMatch | null {
  const snippetLines = trimEdgeBlankLines(snippet.split(/\r?\n/)).map((line) => line.trim());
  if (snippetLines.length === 0 || snippetLines.length > maxSnippetLines) return null;
  if (!hasSubstance(snippetLines)) return null;

  const fileLines = fileContent.split(/\r?\n/);
  const trimmedFileLines = fileLines.map((line) => line.trim());

  for (let start = 0; start + snippetLines.length <= trimmedFileLines.length; start++) {
    let matches = true;
    for (let k = 0; k < snippetLines.length; k++) {
      if (trimmedFileLines[start + k] !== snippetLines[k]) {
        matches = false;
        break;
      }
    }
    if (matches) {
      const end = start + snippetLines.length - 1;
      return { startLine: start + 1, endLine: end + 1, lines: fileLines.slice(start, end + 1) };
    }
  }
  return null;
}

/**
 * Verifies the model's raw candidates against the real sampled file content
 * (spec Design → Extraction flow, step 4), pure and I/O-free:
 * - `evidence_path` must be exactly one of the sampled paths, else dropped.
 * - The snippet must be non-empty, at most `MAX_SNIPPET_LINES`, and match a
 *   contiguous run of real lines in that file — else dropped.
 * - On a match, `evidence_snippet`/`evidence_start_line`/`evidence_end_line`
 *   are replaced with the real file content/line numbers.
 * - `confidence` is clamped to `[CONFIDENCE_MIN, CONFIDENCE_MAX]`.
 * - `category` outside the closed `ConventionCategory` enum is coerced to
 *   `'other'`, not dropped.
 * - Candidates are deduplicated by a normalised `rule`; duplicates are
 *   dropped, keeping the first.
 * - At most `MAX_OUTPUT_CANDIDATES` are kept.
 *
 * Returns the verified subset plus how many input candidates were dropped
 * (verification failures and duplicates combined) for the caller to log —
 * this module does not touch the DB.
 */
export function verifyConventionCandidates(
  candidates: RawConventionCandidate[],
  samples: ConventionSample[],
): VerifyConventionCandidatesResult {
  const sampleContentByPath = new Map(samples.map((sample) => [sample.path, sample.content]));
  const seenRules = new Set<string>();
  const verified: VerifiedCandidate[] = [];
  let droppedCount = 0;

  for (const candidate of candidates) {
    if (verified.length >= MAX_OUTPUT_CANDIDATES) {
      droppedCount++;
      continue;
    }

    const fileContent = sampleContentByPath.get(candidate.evidence_path);
    if (fileContent === undefined) {
      droppedCount++;
      continue;
    }

    const match = findContiguousMatch(fileContent, candidate.evidence_snippet);
    if (!match) {
      droppedCount++;
      continue;
    }

    const rule = capRule(candidate.rule);
    const normalizedRule = normalizeRule(rule);
    if (!normalizedRule || seenRules.has(normalizedRule)) {
      droppedCount++;
      continue;
    }
    seenRules.add(normalizedRule);

    const categoryResult = ConventionCategorySchema.safeParse(candidate.category);
    const category: ConventionCategory = categoryResult.success ? categoryResult.data : 'other';

    verified.push({
      rule,
      category,
      evidence_path: candidate.evidence_path,
      evidence_snippet: match.lines.join('\n'),
      evidence_start_line: match.startLine,
      evidence_end_line: match.endLine,
      confidence: clamp(candidate.confidence, CONFIDENCE_MIN, CONFIDENCE_MAX),
    });
  }

  return { verified, droppedCount };
}
