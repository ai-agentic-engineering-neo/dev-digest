import { and, asc, eq } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { PullEvidenceReader } from '../application/ports.js';
import type { PullInputs } from '../domain/intent.js';

/** Read model over `pull_requests ⋈ repos` and the PR's commits and files. */
export class DrizzlePullEvidenceReader implements PullEvidenceReader {
  constructor(private readonly db: Db) {}

  async load(workspaceId: string, prId: string): Promise<PullInputs | null> {
    const [row] = await this.db
      .select({
        number: t.pullRequests.number,
        title: t.pullRequests.title,
        body: t.pullRequests.body,
        branch: t.pullRequests.branch,
        headSha: t.pullRequests.headSha,
        owner: t.repos.owner,
        name: t.repos.name,
      })
      .from(t.pullRequests)
      .innerJoin(t.repos, eq(t.repos.id, t.pullRequests.repoId))
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
    if (!row) return null;

    // The PR was found in this workspace, so its child rows are in scope.
    const [commits, files] = await Promise.all([
      this.db
        .select({ message: t.prCommits.message })
        .from(t.prCommits)
        .where(eq(t.prCommits.prId, prId))
        .orderBy(asc(t.prCommits.committedAt), asc(t.prCommits.sha)),
      this.db
        .select({
          path: t.prFiles.path,
          additions: t.prFiles.additions,
          deletions: t.prFiles.deletions,
          patch: t.prFiles.patch,
        })
        .from(t.prFiles)
        .where(eq(t.prFiles.prId, prId))
        .orderBy(asc(t.prFiles.path)),
    ]);

    const { owner, name, ...pull } = row;
    return {
      prId,
      repo: { owner, name },
      ...pull,
      commits: commits.map((c) => c.message),
      files,
    };
  }
}
