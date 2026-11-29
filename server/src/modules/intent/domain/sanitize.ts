import type { IntentExtraction } from './intent.js';

export const INTENT_LIMITS = {
  intentChars: 300,
  items: 6,
  itemChars: 160,
  conflicts: 3,
  conflictChars: 200,
} as const;

const FALLBACK_INTENT = 'Untitled pull request';

/**
 * Breaks every spelling of the closing `untrusted` tag (any case, with spaces),
 * which `wrapUntrusted` only does for the exact one.
 */
export function breakUntrustedDelimiters(text: string): string {
  return text.replace(/<(?=\s*\/\s*untrusted)/gi, '<\\');
}

/** One clean line of at most `max` characters. */
export function sanitizeLine(text: string, max: number): string {
  const line = text
    // Invisible format characters (zero width, bidi overrides) go without a trace.
    .replace(/\p{Cf}/gu, '')
    .replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ')
    .trim();
  return Array.from(breakUntrustedDelimiters(line)).slice(0, max).join('').trim();
}

function sanitizeList(items: readonly string[], max: number, chars: number): string[] {
  return items
    .map((item) => sanitizeLine(item, chars))
    .filter((item) => item !== '')
    .slice(0, max);
}

/** Applies the limits to a model answer. An empty intent falls back to the PR title. */
export function sanitizeExtraction(raw: IntentExtraction, title: string): IntentExtraction {
  const intent = sanitizeLine(raw.intent, INTENT_LIMITS.intentChars);
  if (!intent) {
    return {
      intent: sanitizeLine(title, INTENT_LIMITS.intentChars) || FALLBACK_INTENT,
      inScope: [],
      outOfScope: [],
      conflicts: [],
    };
  }
  const { items, itemChars, conflicts, conflictChars } = INTENT_LIMITS;
  return {
    intent,
    inScope: sanitizeList(raw.inScope, items, itemChars),
    outOfScope: sanitizeList(raw.outOfScope, items, itemChars),
    conflicts: sanitizeList(raw.conflicts, conflicts, conflictChars),
  };
}
