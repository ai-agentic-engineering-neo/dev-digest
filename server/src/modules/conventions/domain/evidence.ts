/**
 * Evidence verification: a proposed convention is kept only when its snippet really is in one of
 * the files sent to the model. Line numbers and the stored snippet come from the file.
 */
import { CONVENTION_LIMITS, DEFAULT_CATEGORY } from './convention.js';
import type { SourceFile } from './sample-input.js';

export const EVIDENCE_LIMITS = { minNonSpaceChars: 12, maxLines: 20 } as const;

/** What the model proposed; nothing in it is trusted yet. */
export interface ProposedConvention {
  rule: string;
  category: string;
  evidencePath: string;
  evidenceSnippet: string;
  confidence: number;
}

export interface VerifiedConvention extends ProposedConvention {
  /** 1-based, inclusive. */
  startLine: number;
  endLine: number;
}

export interface Verification {
  verified: VerifiedConvention[];
  dropped: number;
}

export function verifyProposals(
  proposals: readonly ProposedConvention[],
  files: readonly SourceFile[],
): Verification {
  const verified = proposals.flatMap((p) => verifyProposal(p, files) ?? []);
  return { verified, dropped: proposals.length - verified.length };
}

/** null when the proposal has no rule, names a file that was not sent, or quotes code not in it. */
export function verifyProposal(
  proposal: ProposedConvention,
  files: readonly SourceFile[],
): VerifiedConvention | null {
  const rule = collapse(proposal.rule).slice(0, CONVENTION_LIMITS.ruleChars).trim();
  // An exact match against the sent paths also rejects `..` and absolute paths.
  const file = files.find((f) => f.path === proposal.evidencePath);
  if (rule === '' || !file) return null;

  const needle = collapse(proposal.evidenceSnippet);
  if (needle.replaceAll(' ', '').length < EVIDENCE_LIMITS.minNonSpaceChars) return null;

  const lines = file.content.split(/\r?\n/);
  const range = findLines(lines, needle);
  if (!range || range.endLine - range.startLine + 1 > EVIDENCE_LIMITS.maxLines) return null;

  return {
    rule,
    category: normaliseCategory(proposal.category),
    evidencePath: file.path,
    evidenceSnippet: lines.slice(range.startLine - 1, range.endLine).join('\n'),
    startLine: range.startLine,
    endLine: range.endLine,
    confidence: clampConfidence(proposal.confidence),
  };
}

function normaliseCategory(category: string): string {
  const text = collapse(category).toLowerCase().slice(0, CONVENTION_LIMITS.categoryChars).trim();
  return text || DEFAULT_CATEGORY;
}

function clampConfidence(value: number): number {
  return Number.isNaN(value) ? 0 : Math.min(1, Math.max(0, value));
}

function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** First contiguous match of `needle` in the whitespace-normalised file, as a line range. */
function findLines(
  lines: readonly string[],
  needle: string,
): { startLine: number; endLine: number } | null {
  let haystack = '';
  /** Offset in `haystack` where each non-blank line begins. */
  const starts: { offset: number; line: number }[] = [];
  lines.forEach((raw, index) => {
    const text = collapse(raw);
    if (text === '') return;
    if (haystack !== '') haystack += ' ';
    starts.push({ offset: haystack.length, line: index + 1 });
    haystack += text;
  });

  const at = haystack.indexOf(needle);
  if (at < 0) return null;
  const lineAt = (offset: number) => starts.filter((s) => s.offset <= offset).at(-1)?.line ?? 1;
  return { startLine: lineAt(at), endLine: lineAt(at + needle.length - 1) };
}
