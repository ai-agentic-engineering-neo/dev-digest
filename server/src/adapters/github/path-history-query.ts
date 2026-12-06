import type { FilePullHistory } from '@devdigest/shared';

/** Read-only GraphQL for "PRs behind the last commits of each path". No dependencies: the mocks may import it. */

/** A PR is attached to a commit by `associatedPullRequests`; a commit rarely belongs to more than a few. */
const PRS_PER_COMMIT = 3;

export interface PathHistoryQuery {
  query: string;
  /** `n` (commits per path) and `p0..pN`, one per path. The caller adds `owner`, `name` and `ref`. */
  variables: Record<string, string | number>;
}

/** A path never enters the query text: it is a variable `$pN`, aliased as `fN`. */
export function buildPathHistoryQuery(paths: string[], perFile: number): PathHistoryQuery {
  const decls = paths.map((_, i) => `$p${i}: String!`).join(', ');
  const fields = paths
    .map(
      (_, i) =>
        `f${i}: history(path: $p${i}, first: $n) { nodes { associatedPullRequests(first: ${PRS_PER_COMMIT}) { nodes { number title mergedAt author { login } } } } }`,
    )
    .join('\n        ');
  const query = `query PathHistory($owner: String!, $name: String!, $ref: String!, $n: Int!${decls ? `, ${decls}` : ''}) {
  repository(owner: $owner, name: $name) {
    ref(qualifiedName: $ref) {
      target {
        ... on Commit {
        ${fields}
        }
      }
    }
  }
}`;
  const variables: Record<string, string | number> = { n: perFile };
  paths.forEach((p, i) => {
    variables[`p${i}`] = p;
  });
  return { query, variables };
}

interface RawPr {
  number?: unknown;
  title?: unknown;
  mergedAt?: unknown;
  author?: { login?: unknown } | null;
}

/** Lays the `fN` aliases back onto `paths`. A missing branch (`ref: null`) has no history. */
export function parsePathHistory(data: unknown, paths: string[]): FilePullHistory[] {
  const target = (data as { repository?: { ref?: { target?: Record<string, unknown> } | null } } | null)
    ?.repository?.ref?.target;
  if (!target) return [];
  return paths.map((path, i) => {
    const nodes =
      (target[`f${i}`] as { nodes?: { associatedPullRequests?: { nodes?: RawPr[] } }[] } | undefined)?.nodes ?? [];
    const pulls: FilePullHistory['pulls'] = [];
    for (const commit of nodes) {
      for (const pr of commit.associatedPullRequests?.nodes ?? []) {
        if (typeof pr.number !== 'number') continue;
        pulls.push({
          number: pr.number,
          title: typeof pr.title === 'string' ? pr.title : '',
          author: typeof pr.author?.login === 'string' ? pr.author.login : 'unknown',
          merged_at: typeof pr.mergedAt === 'string' ? pr.mergedAt : null,
        });
      }
    }
    return { path, pulls };
  });
}
