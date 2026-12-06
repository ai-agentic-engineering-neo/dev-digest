import { and, asc, eq } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { PullHistoryContextReader } from '../application/ports.js';

/** Read model over `pull_requests` joined to `repos` (both workspace-scoped) and the PR's `pr_files`. */
export class DrizzlePullHistoryContextReader implements PullHistoryContextReader {
  constructor(private readonly db: Db) {}

  async load(workspaceId: string, prId: string) {
    const [row] = await this.db
      .select({
        repoId: t.pullRequests.repoId,
        number: t.pullRequests.number,
        base: t.pullRequests.base,
        owner: t.repos.owner,
        name: t.repos.name,
      })
      .from(t.pullRequests)
      .innerJoin(t.repos, and(eq(t.repos.id, t.pullRequests.repoId), eq(t.repos.workspaceId, workspaceId)))
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
    if (!row) return null;

    // May be empty until the PR page was opened.
    const files = await this.db
      .select({ path: t.prFiles.path })
      .from(t.prFiles)
      .where(eq(t.prFiles.prId, prId))
      .orderBy(asc(t.prFiles.path));
    return { ...row, files: files.map((f) => f.path) };
  }
}
