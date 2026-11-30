/**
 * Hunk headers for the intent classifier. The classifier must never see diff
 * bodies, so this keeps only the `@@ -a,b +c,d @@ <context>` lines of a patch
 * (GitHub `pr_files.patch` or a unified diff). Added, removed and context lines
 * (`+`, `-`, ` `) are never returned: a header line always starts with `@@`.
 */

/** Max hunk headers kept per file. */
export const MAX_HUNK_HEADERS_PER_FILE = 5;
/** Max characters kept per hunk header. */
export const MAX_HUNK_HEADER_CHARS = 120;

const HUNK_HEADER = /^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@(?: .*)?$/;

export interface HunkHeaderOptions {
  maxHeaders?: number;
  maxChars?: number;
}

export function hunkHeadersFromPatch(
  patch: string | null | undefined,
  opts: HunkHeaderOptions = {},
): string[] {
  if (!patch) return [];
  const maxHeaders = opts.maxHeaders ?? MAX_HUNK_HEADERS_PER_FILE;
  const maxChars = opts.maxChars ?? MAX_HUNK_HEADER_CHARS;
  const out: string[] = [];
  for (const rawLine of patch.split('\n')) {
    if (out.length >= maxHeaders) break;
    const line = rawLine.replace(/\r$/, '');
    if (!HUNK_HEADER.test(line)) continue;
    out.push(line.length > maxChars ? line.slice(0, maxChars) : line);
  }
  return out;
}
