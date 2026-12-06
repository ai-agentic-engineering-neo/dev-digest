/**
 * Blast domain ring, prior PRs: the pure rules that turn per-file GitHub history into the list of
 * merged PRs that touched the same files. No ports, no I/O.
 *
 * Shapes assumed from the plan C (steps 1 and 4): `FileHistory = { path, pulls: [{ number, title,
 * author: string | null, mergedAt: string | null }] }`, `PriorPull = { number, title, author,
 * mergedAt, filesOverlap }`, `mergePriorPulls(histories, { currentNumber }) -> PriorPull[]`,
 * `selectHistoryPaths(files) -> string[]`.
 */
import { describe, it, expect } from 'vitest';
import {
  COMMITS_PER_FILE,
  MAX_HISTORY_FILES,
  MAX_PRIOR_PRS,
  mergePriorPulls,
  selectHistoryPaths,
  type FileHistory,
} from '../src/modules/blast/domain/prior-pulls.js';

type Pull = FileHistory['pulls'][number];

const pull = (
  number: number,
  mergedAt: string | null,
  extra: Partial<Pull> = {},
): Pull => ({ number, title: `PR ${number}`, author: 'dev', mergedAt, ...extra });

const file = (path: string, ...pulls: Pull[]): FileHistory => ({ path, pulls });

describe('prior-pulls limits', () => {
  it('uses the limits of the plan', () => {
    expect(MAX_HISTORY_FILES).toBe(20);
    expect(COMMITS_PER_FILE).toBe(10);
    expect(MAX_PRIOR_PRS).toBe(10);
  });
});

describe('selectHistoryPaths', () => {
  it('sorts the paths alphabetically and keeps only the first MAX_HISTORY_FILES', () => {
    const files = Array.from({ length: MAX_HISTORY_FILES + 3 }, (_, i) => `src/f${String(i).padStart(2, '0')}.ts`)
      .reverse();
    const copy = [...files];

    const paths = selectHistoryPaths(files);

    expect(paths).toHaveLength(MAX_HISTORY_FILES);
    expect(paths).toEqual([...files].sort().slice(0, MAX_HISTORY_FILES));
    expect(paths[0]).toBe('src/f00.ts');
    // The caller's array is not reordered.
    expect(files).toEqual(copy);
  });

  it('returns every path of a short list, sorted, and [] for none', () => {
    expect(selectHistoryPaths(['b.ts', 'a.ts'])).toEqual(['a.ts', 'b.ts']);
    expect(selectHistoryPaths([])).toEqual([]);
  });
});

describe('mergePriorPulls', () => {
  it('drops PRs that were never merged and the current PR', () => {
    const result = mergePriorPulls(
      [
        file(
          'src/a.ts',
          pull(3, '2026-03-01T00:00:00Z'),
          pull(5, null), // open or closed without merge
          pull(7, '2026-03-02T00:00:00Z'), // the PR itself
        ),
      ],
      { currentNumber: 7 },
    );

    expect(result.map((p) => p.number)).toEqual([3]);
  });

  it('joins one PR seen through two files into one item with the sorted overlap', () => {
    const result = mergePriorPulls(
      [
        file('src/z.ts', pull(3, '2026-03-01T00:00:00Z', { title: 'Fix limiter' })),
        file('src/a.ts', pull(3, '2026-03-01T00:00:00Z', { title: 'Fix limiter' })),
      ],
      { currentNumber: 99 },
    );

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      number: 3,
      title: 'Fix limiter',
      author: 'dev',
      mergedAt: '2026-03-01T00:00:00Z',
      filesOverlap: ['src/a.ts', 'src/z.ts'],
    });
  });

  it('counts a file once when the same PR comes from several commits of that file', () => {
    const result = mergePriorPulls(
      [file('src/a.ts', pull(3, '2026-03-01T00:00:00Z'), pull(3, '2026-03-01T00:00:00Z'))],
      { currentNumber: 99 },
    );
    expect(result).toHaveLength(1);
    expect(result[0]!.filesOverlap).toEqual(['src/a.ts']);
  });

  it('sorts by overlap size, then by merge time, then by number, all descending', () => {
    const result = mergePriorPulls(
      [
        file(
          'src/x.ts',
          pull(10, '2026-03-01T00:00:00Z'),
          pull(11, '2026-03-05T00:00:00Z'),
          pull(12, '2026-02-01T00:00:00Z'),
          pull(13, '2026-03-05T00:00:00Z'),
        ),
        file('src/y.ts', pull(12, '2026-02-01T00:00:00Z')),
      ],
      { currentNumber: 99 },
    );

    // #12 overlaps two files (first despite being the oldest); #13 and #11 merged at the same time
    // (the higher number first); #10 is the oldest of the one-file PRs.
    expect(result.map((p) => p.number)).toEqual([12, 13, 11, 10]);
    expect(result[0]!.filesOverlap).toEqual(['src/x.ts', 'src/y.ts']);
  });

  it('keeps only MAX_PRIOR_PRS items: the best ones', () => {
    const total = MAX_PRIOR_PRS + 5;
    const pulls = Array.from({ length: total }, (_, i) =>
      pull(100 + i, `2026-01-${String(i + 1).padStart(2, '0')}T00:00:00Z`),
    );

    const result = mergePriorPulls([file('src/a.ts', ...pulls)], { currentNumber: 1 });

    expect(result).toHaveLength(MAX_PRIOR_PRS);
    // Newest first: the last PR created is the newest merged one.
    expect(result.map((p) => p.number)).toEqual(
      Array.from({ length: MAX_PRIOR_PRS }, (_, i) => 100 + total - 1 - i),
    );
  });

  it("replaces a missing author with 'unknown'", () => {
    const result = mergePriorPulls([file('src/a.ts', pull(3, '2026-03-01T00:00:00Z', { author: null }))], {
      currentNumber: 99,
    });
    expect(result[0]!.author).toBe('unknown');
  });

  it('answers [] for no history and for history without merged PRs', () => {
    expect(mergePriorPulls([], { currentNumber: 1 })).toEqual([]);
    expect(mergePriorPulls([file('src/a.ts'), file('src/b.ts', pull(5, null))], { currentNumber: 1 })).toEqual([]);
  });
});
