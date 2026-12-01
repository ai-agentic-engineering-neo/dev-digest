/** Drops proposals that repeat each other or a convention the user has already decided on. */

export const DEDUPE_THRESHOLDS = {
  /** Word Jaccard that makes two rules on overlapping lines the same one. */
  overlapping: 0.3,
  /** Word Jaccard that makes a proposal repeat a decided rule on any path. */
  anywhere: 0.8,
} as const;

export interface DedupeKey {
  rule: string;
  evidencePath: string;
  startLine: number;
  endLine: number;
}

/**
 * Returns the proposals to store, highest confidence first, so the strongest of two duplicates
 * survives. `decided` are the accepted and rejected rows of the repo.
 */
export function dedupeProposals<T extends DedupeKey & { confidence: number }>(
  proposals: readonly T[],
  decided: readonly DedupeKey[],
): T[] {
  const kept: T[] = [];
  for (const proposal of [...proposals].sort((a, b) => b.confidence - a.confidence)) {
    if (decided.some((d) => repeatsDecided(proposal, d))) continue;
    if (kept.some((k) => repeatsInBatch(proposal, k))) continue;
    kept.push(proposal);
  }
  return kept;
}

function repeatsInBatch(a: DedupeKey, b: DedupeKey): boolean {
  return normaliseRule(a.rule) === normaliseRule(b.rule) || sameEvidenceAndWords(a, b);
}

function repeatsDecided(proposal: DedupeKey, decided: DedupeKey): boolean {
  return (
    sameLines(proposal, decided) ||
    sameEvidenceAndWords(proposal, decided) ||
    jaccard(proposal.rule, decided.rule) >= DEDUPE_THRESHOLDS.anywhere
  );
}

/** Exactly the lines a decided rule quotes: the same rule however it is worded now. */
function sameLines(a: DedupeKey, b: DedupeKey): boolean {
  return (
    a.evidencePath === b.evidencePath && a.startLine === b.startLine && a.endLine === b.endLine
  );
}

function sameEvidenceAndWords(a: DedupeKey, b: DedupeKey): boolean {
  return (
    a.evidencePath === b.evidencePath &&
    a.startLine <= b.endLine &&
    b.startLine <= a.endLine &&
    jaccard(a.rule, b.rule) >= DEDUPE_THRESHOLDS.overlapping
  );
}

function words(rule: string): string[] {
  return rule.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

function normaliseRule(rule: string): string {
  return words(rule).join(' ');
}

function jaccard(a: string, b: string): number {
  const left = new Set(words(a));
  const right = new Set(words(b));
  const shared = [...left].filter((w) => right.has(w)).length;
  const union = left.size + right.size - shared;
  return union === 0 ? 0 : shared / union;
}
