import { and, eq, sql } from 'drizzle-orm';
import type { PrMeta } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type {
  PullDiffStats,
  PullMissingStats,
  PullRepoRef,
  PullStore,
} from './ports.js';

/** Drizzle implementation of the pulls `PullStore` port. */
export class PullRepository implements PullStore {
  constructor(private db: Db) {}

  async findRepo(workspaceId: string, repoId: string): Promise<PullRepoRef | undefined> {
    const [repo] = await this.db
      .select({ id: t.repos.id, owner: t.repos.owner, name: t.repos.name })
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, repoId)));
    return repo;
  }

  async upsertFromGitHub(workspaceId: string, repoId: string, pulls: PrMeta[]): Promise<void> {
    // A single INSERT … ON CONFLICT can't touch the same row twice, so keep the
    // last entry per PR number (pagination overlap would otherwise fail the batch).
    const unique = [...new Map(pulls.map((pr) => [pr.number, pr])).values()];
    if (unique.length === 0) return;
    // One statement for the whole page instead of one round trip per PR.
    // On conflict only the fields GitHub can change are refreshed; diff stats
    // keep their backfilled values.
    await this.db
      .insert(t.pullRequests)
      .values(
        unique.map((pr) => ({
          workspaceId,
          repoId,
          number: pr.number,
          title: pr.title,
          author: pr.author,
          branch: pr.branch,
          base: pr.base,
          headSha: pr.head_sha,
          additions: pr.additions,
          deletions: pr.deletions,
          filesCount: pr.files_count,
          status: pr.status,
          openedAt: pr.opened_at ? new Date(pr.opened_at) : null,
          updatedAt: pr.updated_at ? new Date(pr.updated_at) : null,
        })),
      )
      .onConflictDoUpdate({
        target: [t.pullRequests.repoId, t.pullRequests.number],
        set: {
          title: sql`excluded.title`,
          headSha: sql`excluded.head_sha`,
          status: sql`excluded.status`,
          updatedAt: sql`excluded.updated_at`,
        },
      });
  }

  async listMissingDiffStats(repoId: string, limit: number): Promise<PullMissingStats[]> {
    return this.db
      .select({ id: t.pullRequests.id, number: t.pullRequests.number })
      .from(t.pullRequests)
      .where(
        and(
          eq(t.pullRequests.repoId, repoId),
          eq(t.pullRequests.additions, 0),
          eq(t.pullRequests.deletions, 0),
          eq(t.pullRequests.filesCount, 0),
        ),
      )
      .limit(limit);
  }

  async updateDiffStats(pullId: string, stats: PullDiffStats): Promise<void> {
    await this.db
      .update(t.pullRequests)
      .set({
        additions: stats.additions,
        deletions: stats.deletions,
        filesCount: stats.filesCount,
      })
      .where(eq(t.pullRequests.id, pullId));
  }

  async markPolled(repoId: string, at: Date): Promise<void> {
    await this.db.update(t.repos).set({ lastPolledAt: at }).where(eq(t.repos.id, repoId));
  }
}
