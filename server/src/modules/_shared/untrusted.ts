/** Shared-kernel `<untrusted>` neutralisation (pure; moved verbatim from onboarding, D1). */

const CLOSING_OR_OPENING = /<\s*(\/?)(\s*)untrusted/gi;

/**
 * Makes a string unable to open or close an `<untrusted>` block: `<` of
 * `<untrusted` / `</ untrusted` (any case or spacing) becomes `&lt;`.
 */
export function neutralizeUntrusted(text: string): string {
  return text.replace(CLOSING_OR_OPENING, (_m, slash: string, ws: string) => `&lt;${slash}${ws}untrusted`);
}

/** One-line variant for facts and ids: also folds line breaks. */
export function neutralizeLine(text: string): string {
  return neutralizeUntrusted(text).replace(/[\r\n]+/g, ' ');
}

/** Path attribute neutralisation (AC-50, F8): no `"`, `<`, `>`, CR or LF survives. */
export function neutralizePath(path: string): string {
  return neutralizeLine(path).replace(/"/g, "'").replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
