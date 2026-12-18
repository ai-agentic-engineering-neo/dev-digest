import { MAX_HUNKS_PER_FILE } from '../constants.js';
import type { HunkFact } from '../types.js';

// Anchored and linear-time: the patch is attacker-controlled. Only the header numbers are read (AC-3).
const HUNK_HEADER_RE = /^@@ -(\d{1,9})(?:,(\d{1,9}))? \+(\d{1,9})(?:,(\d{1,9}))? @@/;

/**
 * New-side hunk ranges from `@@ -a,b +c,d @@` headers only (AC-4). `d` absent = 1;
 * `d = 0` hunks are dropped; at most the first 20 are kept. `valid` = at least one
 * well-formed header was seen (a file without one is usable for file-level refs only).
 */
export function parseHunkRanges(
  patch: string | null,
  fileIndex: number,
): { hunks: HunkFact[]; valid: boolean } {
  if (patch === null || patch.length === 0) return { hunks: [], valid: false };
  const hunks: HunkFact[] = [];
  let valid = false;
  let pos = 0;
  while (pos < patch.length) {
    let end = patch.indexOf('\n', pos);
    if (end === -1) end = patch.length;
    if (patch.charCodeAt(pos) === 64 /* @ */) {
      const m = HUNK_HEADER_RE.exec(patch.slice(pos, Math.min(end, pos + 80)));
      if (m) {
        valid = true;
        const newLines = m[4] === undefined ? 1 : Number(m[4]);
        if (newLines > 0) {
          const hunkIndex = hunks.length;
          hunks.push({
            id: `hunk:${fileIndex}.${hunkIndex}`,
            fileIndex,
            hunkIndex,
            oldStart: Number(m[1]),
            oldLines: m[2] === undefined ? 1 : Number(m[2]),
            newStart: Number(m[3]),
            newLines,
          });
          if (hunks.length >= MAX_HUNKS_PER_FILE) break;
        }
      }
    }
    pos = end + 1;
  }
  return { hunks, valid };
}
