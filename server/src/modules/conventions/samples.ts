import { readContainedFile } from '../../platform/contained-read.js';
import {
  CONFIG_FILES,
  CONFIG_FILE_MAX_BYTES,
  RANKED_FILE_MAX_BYTES,
  RANKED_FILE_MAX_LINES,
} from './constants.js';

/** One sampled file: its repo-relative path and its (possibly truncated) content. */
export interface ConventionSample {
  path: string;
  content: string;
}

/** Cuts `content` to at most `maxBytes` UTF-8 bytes, on a whole-character boundary. */
function truncateBytes(content: string, maxBytes: number): string {
  const buf = Buffer.from(content, 'utf8');
  if (buf.byteLength <= maxBytes) return content;
  // Decoding a byte-sliced buffer can leave a trailing replacement character
  // if the cut lands mid-codepoint; drop it rather than emit U+FFFD.
  return buf.subarray(0, maxBytes).toString('utf8').replace(/�+$/, '');
}

/** Cuts `content` to at most `maxLines` lines (applied after the byte cap). */
function truncateLines(content: string, maxLines: number): string {
  const lines = content.split('\n');
  if (lines.length <= maxLines) return content;
  return lines.slice(0, maxLines).join('\n');
}

/**
 * Builds the deterministic, no-model-call sample list for conventions
 * extraction (spec Design → Extraction flow, step 2):
 * - the fixed config-file list (`constants.CONFIG_FILES`), each truncated to
 *   `CONFIG_FILE_MAX_BYTES`;
 * - the given ranked source-file paths (already selected by
 *   `repoIntel.getConventionSamples(repoId, RANKED_FILE_COUNT)` — this module
 *   does no repo-intel I/O itself), each truncated to `RANKED_FILE_MAX_BYTES`
 *   then `RANKED_FILE_MAX_LINES`.
 *
 * Every read goes through `readContainedFile`, which already refuses symlink
 * escapes, absolute paths and oversize files and returns `null` for any file
 * that can't be read safely — that's treated as "skip", not an error.
 */
export async function buildConventionSamples(
  cloneRoot: string,
  rankedPaths: string[],
): Promise<ConventionSample[]> {
  const samples: ConventionSample[] = [];

  for (const rel of CONFIG_FILES) {
    // No `maxBytes` override: readContainedFile's own cap (2 MB) just guards
    // against something absurd; the real ~3 KB cap is applied below as a
    // truncation, not a read refusal, so an oversize config file is still
    // sampled (truncated) rather than silently skipped.
    const content = await readContainedFile(cloneRoot, rel);
    if (content === null) continue;
    samples.push({ path: rel, content: truncateBytes(content, CONFIG_FILE_MAX_BYTES) });
  }

  for (const rel of rankedPaths) {
    const content = await readContainedFile(cloneRoot, rel);
    if (content === null) continue;
    const byBytes = truncateBytes(content, RANKED_FILE_MAX_BYTES);
    samples.push({ path: rel, content: truncateLines(byBytes, RANKED_FILE_MAX_LINES) });
  }

  return samples;
}
