/**
 * archive adapter — reads markdown out of an uploaded .zip, in memory only.
 *
 * Security model (skill import): nothing is written to disk and nothing is
 * executed. Only `.md` entries are inflated and decoded as UTF-8; every other
 * entry is listed by name and never decompressed. Limits are checked from the
 * central directory BEFORE inflating (entry count, declared uncompressed size)
 * and re-checked on the actual inflated bytes, so a lying header can't sneak a
 * zip bomb through.
 */
import { unzipSync } from 'fflate';

export interface ArchiveLimits {
  /** Max file entries (directories excluded). */
  maxEntries: number;
  /** Max total uncompressed bytes across ALL file entries. */
  maxTotalBytes: number;
}

export const DEFAULT_ARCHIVE_LIMITS: ArchiveLimits = {
  maxEntries: 100,
  maxTotalBytes: 2 * 1024 * 1024,
};

export interface ArchiveEntries {
  markdown: { path: string; text: string }[];
  ignored: string[];
}

/** A corrupt archive or one over the limits. The message is safe to show. */
export class ArchiveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ArchiveError';
  }
}

const isDirectory = (name: string) => name.endsWith('/');
const isMacMetadata = (name: string) =>
  name.startsWith('__MACOSX/') || name.split('/').pop() === '.DS_Store';
const isMarkdown = (name: string) => name.toLowerCase().endsWith('.md');

export class FflateArchiveReader {
  constructor(private readonly limits: ArchiveLimits = DEFAULT_ARCHIVE_LIMITS) {}

  readMarkdownEntries(bytes: Uint8Array): ArchiveEntries {
    const ignored: string[] = [];
    let entries = 0;
    let declaredTotal = 0;
    let overLimit: string | undefined;

    let files: Record<string, Uint8Array>;
    try {
      files = unzipSync(bytes, {
        // Called for every central-directory entry before anything is inflated.
        filter: (file) => {
          if (overLimit || isDirectory(file.name) || isMacMetadata(file.name)) return false;
          entries += 1;
          declaredTotal += file.originalSize;
          if (entries > this.limits.maxEntries) {
            overLimit = `The archive has more than ${this.limits.maxEntries} files.`;
            return false;
          }
          if (declaredTotal > this.limits.maxTotalBytes) {
            overLimit = `The archive unpacks to more than ${formatBytes(this.limits.maxTotalBytes)}.`;
            return false;
          }
          if (!isMarkdown(file.name)) {
            ignored.push(file.name);
            return false;
          }
          return true;
        },
      });
    } catch (err) {
      throw new ArchiveError(`Not a readable zip archive (${(err as Error).message}).`);
    }
    if (overLimit) throw new ArchiveError(overLimit);

    // Re-check what was actually inflated (headers can lie).
    const inflated = Object.values(files).reduce((n, f) => n + f.length, 0);
    if (inflated > this.limits.maxTotalBytes) {
      throw new ArchiveError(`The archive unpacks to more than ${formatBytes(this.limits.maxTotalBytes)}.`);
    }

    const decoder = new TextDecoder('utf-8');
    const markdown = Object.entries(files)
      .map(([path, data]) => ({ path, text: decoder.decode(data) }))
      .sort((a, b) => a.path.localeCompare(b.path));
    return { markdown, ignored: ignored.sort() };
  }
}

function formatBytes(n: number): string {
  return n >= 1024 * 1024 ? `${n / (1024 * 1024)} MB` : `${Math.round(n / 1024)} KB`;
}
