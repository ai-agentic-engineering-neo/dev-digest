/** Plain-text cleaning for stored model text (AC-21) and the inline-code token scan (AC-22). Pure. */

// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f]/g;
const INLINE_CODE_RE = /`([^`\n]+)`/g;

/**
 * Removes control characters (spaces stay), truncates to `max` with a trailing
 * `…` and returns null when nothing but whitespace is left. HTML/Markdown stay as plain text.
 */
export function cleanText(text: string, max: number): string | null {
  const stripped = text.replace(CONTROL_RE, '').trim();
  if (stripped === '') return null;
  if (stripped.length <= max) return stripped;
  let end = Math.max(0, max - 1);
  const code = stripped.charCodeAt(end - 1);
  // Do not split a surrogate pair.
  if (end > 0 && code >= 0xd800 && code <= 0xdbff) end -= 1;
  return `${stripped.slice(0, end)}…`;
}

/** The backtick spans of a text, in order (AC-22). */
export function inlineCodeTokens(text: string): string[] {
  const tokens: string[] = [];
  for (const m of text.matchAll(INLINE_CODE_RE)) tokens.push(m[1]!);
  return tokens;
}
