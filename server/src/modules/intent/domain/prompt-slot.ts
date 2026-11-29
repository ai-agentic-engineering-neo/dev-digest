import type { IntentSource, PrIntent } from './intent.js';
import { breakUntrustedDelimiters } from './sanitize.js';

export interface SourceSummary {
  used: string[];
  /** Links that were not loaded, each with the reason; plus a thin description. */
  missing: string[];
}

function label(source: IntentSource, externalRefs: boolean): string {
  if (source.kind === 'external' && !externalRefs) return 'external link';
  if (source.kind === 'issue') return `issue ${source.ref}`;
  if (source.kind === 'doc') return `doc ${source.ref}`;
  if (source.kind === 'external') return `external link ${source.ref}`;
  return source.kind;
}

/** Short names of what an intent rests on and what it lacks. */
export function summarizeSources(
  sources: readonly IntentSource[],
  opts: { externalRefs: boolean } = { externalRefs: true },
): SourceSummary {
  const linked = (s: IntentSource) =>
    s.kind === 'doc' || s.kind === 'issue' || s.kind === 'external';
  return {
    used: sources.filter((s) => s.status === 'used').map((s) => label(s, opts.externalRefs)),
    missing: sources
      .filter((s) => s.status !== 'used' && (linked(s) || s.kind === 'description'))
      .map((s) => `${label(s, opts.externalRefs)} (${s.status})`),
  };
}

function list(title: string, items: readonly string[]): string[] {
  return items.length > 0 ? [`${title}:`, ...items.map((i) => `- ${i}`)] : [];
}

/** The body of the reviewer's `## Stated intent` slot (wrapped as untrusted there). */
export function formatIntentSlot(intent: PrIntent): string {
  const { used, missing } = summarizeSources(intent.sources, { externalRefs: false });
  const basis = [
    used.length > 0 ? `used: ${used.join(', ')}` : '',
    missing.length > 0 ? `missing: ${missing.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('; ');
  return breakUntrustedDelimiters(
    [
      `Intent: ${intent.intent}`,
      ...list('In scope', intent.inScope),
      ...list('Out of scope', intent.outOfScope),
      `Confidence: ${intent.confidence}${basis ? ` (${basis})` : ''}`,
    ].join('\n'),
  );
}
