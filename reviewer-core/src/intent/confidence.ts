import type { IntentConfidence, IntentSource } from '@devdigest/shared';
import { INTENT_SUBSTANTIVE_DESCRIPTION_CHARS } from './constants.js';
import { sanitizeUntrusted } from './sanitize.js';

const RANK: Record<IntentConfidence, number> = { low: 0, medium: 1, high: 2 };

/**
 * True when the description carries real content: after sanitizing and dropping
 * markdown headings and checkbox lines, enough non-whitespace characters remain.
 */
export function isSubstantiveDescription(desc: string | null | undefined): boolean {
  if (!desc) return false;
  const kept = sanitizeUntrusted(desc)
    .split('\n')
    .filter((line) => !/^\s*#{1,6}\s/.test(line) && !/^\s*[-*]\s*\[[ xX]\]/.test(line))
    .join('');
  return kept.replace(/\s+/g, '').length >= INTENT_SUBSTANTIVE_DESCRIPTION_CHARS;
}

interface CeilingInput {
  description: string | null;
  sources: IntentSource[];
}

function usedKinds(input: CeilingInput): Set<string> {
  return new Set(input.sources.filter((s) => s.status === 'used').map((s) => s.kind));
}

/** Maximum confidence the sources justify; the model may only lower it. */
export function intentConfidenceCeiling(input: CeilingInput): IntentConfidence {
  const kinds = usedKinds(input);
  if (kinds.has('closing_issue') || kinds.has('doc')) return 'high';
  if (kinds.has('linked_issue') || kinds.has('branch_issue') || isSubstantiveDescription(input.description)) {
    return 'medium';
  }
  return 'low';
}

/** True when a description, ticket or doc backs the motivation (not just code). */
export function hasStrongSource(input: CeilingInput): boolean {
  if (isSubstantiveDescription(input.description)) return true;
  const kinds = usedKinds(input);
  return (
    kinds.has('closing_issue') || kinds.has('linked_issue') || kinds.has('branch_issue') || kinds.has('doc')
  );
}

/** The lower of two confidence levels. */
export function clampConfidence(a: IntentConfidence, b: IntentConfidence): IntentConfidence {
  return RANK[a] <= RANK[b] ? a : b;
}
