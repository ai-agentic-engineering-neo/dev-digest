import type { Confidence, IntentSource, SourceStatus } from './intent.js';

/** A reference the author made that could not be loaded. */
const UNLOADED: readonly SourceStatus[] = [
  'not_fetched',
  'not_found',
  'unavailable',
  'skipped_limit',
];

const LOWERED: Record<Confidence, Confidence> = { high: 'medium', medium: 'low', low: 'low' };

const isLinked = (s: IntentSource) =>
  s.kind === 'doc' || s.kind === 'issue' || s.kind === 'external';

/** Decided from what was actually obtained; the model's opinion is never asked. */
export function deriveConfidence(
  sources: readonly IntentSource[],
  substantive: boolean,
): Confidence {
  const documented = sources.some(
    (s) => (s.kind === 'doc' || s.kind === 'issue') && s.status === 'used',
  );
  const base: Confidence =
    substantive && documented ? 'high' : substantive || documented ? 'medium' : 'low';
  const missing = sources.some((s) => isLinked(s) && UNLOADED.includes(s.status));
  return missing ? LOWERED[base] : base;
}
