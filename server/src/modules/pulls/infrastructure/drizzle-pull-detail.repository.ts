import { and, eq } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { PullDetailRepository, PullDetailSnapshot } from '../application/ports.js';

export class DrizzlePullDetailRepository implements PullDetailRepository {
  constructor(private readonly db: Db) {}

  async replaceDetail(
    workspaceId: string,
    prId: string,
    detail: PullDetailSnapshot,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      // First, because it locks the PR row: overlapping refreshes of one PR then
      // run one after the other instead of both inserting their rows.
      const [updated] = await tx
        .update(t.pullRequests)
        .set({
          // Kept current here too (not only by the list sync), so a stored PR
          // intent can tell that the PR changed.
          title: detail.title,
          headSha: detail.head_sha,
          branch: detail.branch,
          body: detail.body ?? null,
          // Diff stats aren't on GitHub's PR-list payload — backfill them from
          // the detail fetch so the Pull Requests list shows real size/files.
          additions: detail.additions,
          deletions: detail.deletions,
          filesCount: detail.files_count,
        })
        .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)))
        .returning({ id: t.pullRequests.id });
      if (!updated) return;

      await tx.delete(t.prFiles).where(eq(t.prFiles.prId, prId));
      if (detail.files.length > 0) {
        await tx.insert(t.prFiles).values(
          detail.files.map((f) => ({
            prId,
            path: f.path,
            additions: f.additions,
            deletions: f.deletions,
            patch: f.patch ?? null,
          })),
        );
      }
      await tx.delete(t.prCommits).where(eq(t.prCommits.prId, prId));
      if (detail.commits.length > 0) {
        await tx.insert(t.prCommits).values(
          detail.commits.map((c) => ({
            prId,
            sha: c.sha,
            message: c.message,
            author: c.author,
            committedAt: c.committed_at ? new Date(c.committed_at) : null,
          })),
        );
      }
    });
  }
}
