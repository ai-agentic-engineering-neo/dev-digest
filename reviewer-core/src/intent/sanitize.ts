// Invisible / bidi characters: zero-width (200B–200F), bidi embeddings (202A–202E),
// bidi isolates (2066–2069) and the BOM (FEFF).
const INVISIBLE = /[​-‏‪-‮⁦-⁩﻿]/g;
// C0/C1 control characters except \t (09) and \n (0A).
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g;
const HTML_COMMENT = /<!--[\s\S]*?-->/g;

/**
 * Normalizes untrusted text before it is wrapped for the model: NFKC, invisible
 * and control characters stripped, HTML comments removed. This is hygiene, not a
 * defense — the defense is INJECTION_GUARD + wrapUntrusted (no keyword filtering).
 */
export function sanitizeUntrusted(s: string): string {
  return s.normalize('NFKC').replace(INVISIBLE, '').replace(CONTROL, '').replace(HTML_COMMENT, '');
}

/** Truncates to `max` characters, appending an ellipsis when cut. */
export function truncate(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, Math.max(0, max - 1))}…`;
}
