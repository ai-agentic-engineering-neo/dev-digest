/** Pure repo-doc path check shared by the intent module and the git adapter (no imports). */

export const DOC_EXTENSIONS = ['.md', '.mdx', '.markdown', '.txt', '.rst', '.adoc'] as const;
export const MAX_DOC_PATH_CHARS = 512;

/** Repo-relative doc path: no traversal, dot-segments, leading '-' or '/', NUL, backslash; doc extension only. */
export function isSafeDocPath(p: string): boolean {
  if (!p || p.length > MAX_DOC_PATH_CHARS || p.includes('\0') || p.includes('\\')) return false;
  if (p.startsWith('/') || p.startsWith('-')) return false;
  for (const s of p.split('/')) {
    if (s === '' || s === '..' || s.startsWith('.')) return false;
  }
  const lower = p.toLowerCase();
  return DOC_EXTENSIONS.some((e) => lower.endsWith(e));
}
