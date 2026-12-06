/**
 * Adapter layer, no network: the pure GraphQL builder and parser for "PRs that touched these
 * paths". The query is read-only, and a path never reaches the query text: it is a variable.
 *
 * Shapes assumed from the plan C (steps 1 and 3): `buildPathHistoryQuery(paths, perFile) ->
 * { query, variables }` with variables `p0..pN` (the octokit method adds owner, name, ref and n),
 * aliases `f0..fN`, and `parsePathHistory(data, paths) -> FilePullHistory[]`, where `data` is the
 * GraphQL `data`: `repository.ref.target.fN.nodes[].associatedPullRequests.nodes[]`.
 */
import { describe, it, expect } from 'vitest';
import {
  buildPathHistoryQuery,
  parsePathHistory,
} from '../src/adapters/github/path-history-query.js';

const EVIL = 'b"){x}';

describe('buildPathHistoryQuery', () => {
  it('gives each path an alias fN and a variable $pN, and keeps the path out of the query text', () => {
    const { query, variables } = buildPathHistoryQuery(['a.ts', EVIL], 10);

    expect(query).toMatch(/\bf0\b/);
    expect(query).toMatch(/\bf1\b/);
    expect(query).not.toMatch(/\bf2\b/);
    expect(query).toContain('$p0');
    expect(query).toContain('$p1');
    for (const v of ['$owner', '$name', '$ref', '$n']) expect(query).toContain(v);

    expect(variables.p0).toBe('a.ts');
    expect(variables.p1).toBe(EVIL);
    expect(query).not.toContain(EVIL);
    expect(query).not.toContain('a.ts');
    expect(query).not.toContain('x}');
  });

  it('is a read-only query', () => {
    const { query } = buildPathHistoryQuery(['a.ts'], 5);
    expect(query.trimStart()).toMatch(/^query\b/);
    expect(query.toLowerCase()).not.toContain('mutation');
  });
});

function data(f: Record<string, unknown>) {
  return { repository: { ref: { target: f } } };
}

const commit = (...prs: unknown[]) => ({ associatedPullRequests: { nodes: prs } });

describe('parsePathHistory', () => {
  it('lays the aliases back onto the paths, in the order of the paths', () => {
    const result = parsePathHistory(
      data({
        f0: { nodes: [commit({ number: 3, title: 'Fix', mergedAt: '2026-03-01T00:00:00Z', author: { login: 'alice' } })] },
        f1: { nodes: [commit({ number: 4, title: 'Add', mergedAt: '2026-03-02T00:00:00Z', author: { login: 'bob' } })] },
      }),
      ['src/a.ts', 'src/b.ts'],
    );

    expect(result).toEqual([
      { path: 'src/a.ts', pulls: [{ number: 3, title: 'Fix', author: 'alice', merged_at: '2026-03-01T00:00:00Z' }] },
      { path: 'src/b.ts', pulls: [{ number: 4, title: 'Add', author: 'bob', merged_at: '2026-03-02T00:00:00Z' }] },
    ]);
  });

  it("answers author 'unknown' for a deleted account and merged_at null for an unmerged PR", () => {
    const result = parsePathHistory(
      data({
        f0: { nodes: [commit({ number: 5, title: 'Draft', mergedAt: null, author: null })] },
      }),
      ['src/a.ts'],
    );

    expect(result).toEqual([
      { path: 'src/a.ts', pulls: [{ number: 5, title: 'Draft', author: 'unknown', merged_at: null }] },
    ]);
  });

  it('collects the PRs of every commit of a path and gives [] pulls to a commit without PRs', () => {
    const result = parsePathHistory(
      data({
        f0: {
          nodes: [
            commit({ number: 1, title: 'One', mergedAt: '2026-01-01T00:00:00Z', author: { login: 'a' } }),
            commit(),
            commit({ number: 2, title: 'Two', mergedAt: '2026-01-02T00:00:00Z', author: { login: 'b' } }),
          ],
        },
        f1: { nodes: [commit()] },
      }),
      ['src/a.ts', 'src/b.ts'],
    );

    expect(result[0]!.pulls.map((p) => p.number)).toEqual([1, 2]);
    expect(result[1]).toEqual({ path: 'src/b.ts', pulls: [] });
  });

  it('answers [] when the branch does not exist (ref: null)', () => {
    expect(parsePathHistory({ repository: { ref: null } }, ['src/a.ts'])).toEqual([]);
  });
});
