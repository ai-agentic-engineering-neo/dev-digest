/** Prior PRs: pure rules that turn per-file GitHub history into the merged PRs that touched the same files. */

export const MAX_HISTORY_FILES = 20;
export const COMMITS_PER_FILE = 10;
export const MAX_PRIOR_PRS = 10;

export interface FileHistory {
  path: string;
  pulls: { number: number; title: string; author: string | null; mergedAt: string | null }[];
}

export interface PriorPull {
  number: number;
  title: string;
  author: string;
  mergedAt: string;
  filesOverlap: string[];
}

/** The paths asked from GitHub: alphabetical, capped. The input is not reordered. */
export function selectHistoryPaths(files: string[]): string[] {
  return [...files].sort().slice(0, MAX_HISTORY_FILES);
}

const time = (iso: string): number => Date.parse(iso) || 0;

/**
 * Merged PRs other than the current one, each with the sorted set of the files it shares.
 * Most shared files first, then newest merge, then highest number; at most `MAX_PRIOR_PRS`.
 */
export function mergePriorPulls(histories: FileHistory[], opts: { currentNumber: number }): PriorPull[] {
  const byNumber = new Map<number, PriorPull>();
  for (const { path, pulls } of histories) {
    for (const pr of pulls) {
      if (pr.mergedAt === null || pr.number === opts.currentNumber) continue;
      const known = byNumber.get(pr.number);
      if (!known) {
        byNumber.set(pr.number, {
          number: pr.number,
          title: pr.title,
          author: pr.author ?? 'unknown',
          mergedAt: pr.mergedAt,
          filesOverlap: [path],
        });
      } else if (!known.filesOverlap.includes(path)) {
        known.filesOverlap.push(path);
      }
    }
  }
  return [...byNumber.values()]
    .map((p) => ({ ...p, filesOverlap: [...p.filesOverlap].sort() }))
    .sort(
      (a, b) =>
        b.filesOverlap.length - a.filesOverlap.length ||
        time(b.mergedAt) - time(a.mergedAt) ||
        b.number - a.number,
    )
    .slice(0, MAX_PRIOR_PRS);
}
