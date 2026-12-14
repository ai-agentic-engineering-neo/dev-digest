import { unzipSync } from 'fflate';
import type { ArtifactFileResult } from '@devdigest/shared';

/**
 * Pull one text file out of a GitHub artifact zip. Two passes: list entries with
 * a filter that never inflates, check `originalSize`, then inflate only that entry.
 */
export function extractSingleFile(
  zip: Uint8Array,
  fileName: string,
  maxBytes: number,
): ArtifactFileResult {
  let declared: number | undefined;
  try {
    unzipSync(zip, {
      filter: (f) => {
        if (f.name === fileName) declared = f.originalSize;
        return false;
      },
    });
  } catch {
    return { status: 'missing' };
  }
  if (declared === undefined) return { status: 'missing' };
  if (declared > maxBytes) return { status: 'too_large' };
  let bytes: Uint8Array | undefined;
  try {
    bytes = unzipSync(zip, { filter: (f) => f.name === fileName })[fileName];
  } catch {
    return { status: 'missing' };
  }
  if (!bytes) return { status: 'missing' };
  if (bytes.length > maxBytes) return { status: 'too_large' };
  try {
    return { status: 'ok', content: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    return { status: 'not_text' };
  }
}
