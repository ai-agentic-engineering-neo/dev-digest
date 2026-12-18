/** Shared-kernel secret redaction (pure; moved verbatim from onboarding, D1). */

export type RedactionCounts = Record<string, number>;

// ---- Redaction (AC-59) ----
export const REDACTED = '[REDACTED]';
/** AC-59 entropy class: tokens of 32+ chars at >= 4.0 bits per character. */
export const ENTROPY_MIN_LENGTH = 32;
export const ENTROPY_MIN_BITS = 4.0;

export interface RedactionPattern {
  /** Stable class name; the key in `coverage.redactions.*`. */
  cls: string;
  /** Global, linear-time regex. Use with `String.replace` (it resets `lastIndex`). */
  pattern: RegExp;
  /** Capture group whose text is replaced (the rest of the match is kept). Whole match when absent. */
  valueGroup?: number;
}

/**
 * Applied in this fixed order (deterministic counts, AC-7). The entropy class
 * is `ENTROPY_TOKEN_RE` + the thresholds above and runs last, outside this table.
 */
export const REDACTION_PATTERNS: readonly RedactionPattern[] = [
  { cls: 'pem', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { cls: 'sk', pattern: /\bsk[-_](?:live_)?[A-Za-z0-9_-]{20,}/g },
  { cls: 'aws', pattern: /\bAKIA[0-9A-Z]{16}\b/g },
  { cls: 'github', pattern: /\b(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,}/g },
  { cls: 'slack', pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}/g },
  { cls: 'google', pattern: /\bAIza[0-9A-Za-z_-]{35}/g },
  { cls: 'jwt', pattern: /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g },
  { cls: 'url_userinfo', pattern: /(:\/\/)([^\s/:@]+:[^\s/@]+)(@)/g, valueGroup: 2 },
  {
    cls: 'assignment',
    pattern: /\b(?:password|secret|token|api[_-]?key)\s*[:=]\s*(\S{8,})/gi,
    valueGroup: 1,
  },
];

export const ENTROPY_CLASS = 'entropy';
export const ENTROPY_TOKEN_RE = /[A-Za-z0-9+/=_-]{32,}/g;

/** Shannon entropy in bits per character. */
export function bitsPerChar(s: string): number {
  const freq = new Map<string, number>();
  for (const ch of s) freq.set(ch, (freq.get(ch) ?? 0) + 1);
  let h = 0;
  for (const n of freq.values()) {
    const p = n / s.length;
    h -= p * Math.log2(p);
  }
  return h;
}

/**
 * Replaces secrets with `[REDACTED]` and counts them per class (AC-59).
 * Patterns run in the fixed order of `REDACTION_PATTERNS`, the entropy class
 * last; all regexes are linear-time (input is attacker-controlled). Output
 * is idempotent: already-redacted text is never counted or replaced again.
 */
export function redactText(text: string): { text: string; counts: RedactionCounts } {
  const counts: RedactionCounts = {};
  const bump = (cls: string): void => {
    counts[cls] = (counts[cls] ?? 0) + 1;
  };
  let out = text;

  for (const { cls, pattern, valueGroup } of REDACTION_PATTERNS) {
    out = out.replace(pattern, (...args: unknown[]) => {
      const match = args[0] as string;
      if (valueGroup === undefined) {
        bump(cls);
        return REDACTED;
      }
      const value = args[valueGroup] as string;
      if (value === REDACTED) return match;
      bump(cls);
      const at = match.indexOf(value);
      return match.slice(0, at) + REDACTED + match.slice(at + value.length);
    });
  }

  out = out.replace(ENTROPY_TOKEN_RE, (token: string) => {
    if (token.length < ENTROPY_MIN_LENGTH || bitsPerChar(token) < ENTROPY_MIN_BITS) return token;
    bump(ENTROPY_CLASS);
    return REDACTED;
  });

  return { text: out, counts };
}

/** Sums per-class counts; inputs are not mutated. */
export function addCounts(a: RedactionCounts, b: RedactionCounts): RedactionCounts {
  const out: RedactionCounts = { ...a };
  for (const [cls, n] of Object.entries(b)) out[cls] = (out[cls] ?? 0) + n;
  return out;
}
