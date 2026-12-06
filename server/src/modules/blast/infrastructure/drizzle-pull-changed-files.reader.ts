import { and, asc, eq } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { PullChangedFilesReader } from '../application/ports.js';

/** Read model over `pull_requests` (workspace-scoped) and the PR's `pr_files`. */
export class DrizzlePullChangedFilesReader implements PullChangedFilesReader {
  constructor(private readonly db: Db) {}

  async load(workspaceId: string, prId: string): Promise<{ repoId: string; files: string[] } | null> {
    const [pr] = await this.db
      .select({ repoId: t.pullRequests.repoId })
      .from(t.pullRequests)
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
    if (!pr) return null;

    // The PR is in this workspace, so its files are in scope. May be empty until the PR page was opened.
    const rows = await this.db
      .select({ path: t.prFiles.path })
      .from(t.prFiles)
      .where(eq(t.prFiles.prId, prId))
      .orderBy(asc(t.prFiles.path));
    return { repoId: pr.repoId, files: rows.map((r) => r.path) };
  }
}
