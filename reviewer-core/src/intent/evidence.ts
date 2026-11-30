import type { IntentEvidenceLevel } from '@devdigest/shared';

/** Bump when the classifier prompt or output semantics change (cache key). */
export const INTENT_PROMPT_VERSION = 'intent-v1';

/** Upper bound on the final confidence per evidence level. */
export const EVIDENCE_CEILING: Record<IntentEvidenceLevel, number> = {
  high: 1.0,
  medium: 0.75,
  low: 0.45,
};

const MIN_BODY_CHARS = 80;
/** Bounds regex work on author-controlled bodies (reviewer-core cannot import server constants). */
const MAX_BODY_SCAN_CHARS = 16_000;

/** True when the PR body carries real prose, not just a filled-in template. */
export function isNonTrivialBody(body: string | null | undefined): boolean {
  if (!body) return false;
  const cleaned = body
    .slice(0, MAX_BODY_SCAN_CHARS)
    .replace(/<!--[\s\S]*?-->/g, '')
    .split('\n')
    .filter((line) => {
      const l = line.trim();
      if (l === '') return false;
      if (/^[-*+]\s*\[[ xX]\]/.test(l)) return false; // checkbox line
      if (/^#{1,6}(\s.*)?$/.test(l)) return false; // heading-only template line
      return true;
    })
    .join('\n')
    .trim();
  return cleaned.length >= MIN_BODY_CHARS;
}

export function evidenceLevel(input: {
  bodyNonTrivial: boolean;
  linkedOk: number;
  linkedFailed: number;
}): IntentEvidenceLevel {
  const { bodyNonTrivial, linkedOk, linkedFailed } = input;
  if (linkedOk >= 1 && bodyNonTrivial && linkedFailed === 0) return 'high';
  if (bodyNonTrivial || linkedOk >= 1) return 'medium';
  return 'low';
}

/** Model confidence clamped to 0..1 (NaN -> 0), then capped by the evidence ceiling. */
export function finalConfidence(modelConfidence: number, level: IntentEvidenceLevel): number {
  const c = Number.isFinite(modelConfidence) ? Math.min(1, Math.max(0, modelConfidence)) : 0;
  return Math.min(c, EVIDENCE_CEILING[level]);
}
