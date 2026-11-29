import { and, desc, eq, inArray } from 'drizzle-orm';
import type { PrCommit, PrDetail, PrFile, PrMeta } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import { executor } from '../../db/tx.js';
import type { TxHandle } from '../../platform/unit-of-work.js';
import type { DiffStats, PullRecord, RepoCoords } from './types.js';
import type { PullsStore } from './ports.js';

type PullRow = typeof t.pullRequests.$inferSelect;

/** Row → domain record. Infrastructure-side mapper: the row type stops here. */
function toPullRecord(row: PullRow): PullRecord {
  return {
    id: row.id,
    repoId: row.repoId,
    number: row.number,
    title: row.title,
    author: row.author,
    branch: row.branch,
    base: row.base,
    headSha: row.headSha,
    lastReviewedSha: row.lastReviewedSha,
    additions: row.additions,
    deletions: row.deletions,
    filesCount: row.filesCount,
    status: row.status,
    body: row.body,
    openedAt: row.openedAt,
    updatedAt: row.updatedAt,
  };
}

const toDate = (iso: string | null | undefined): Date | null => (iso ? new Date(iso) : null);

/**
 * pulls — data access for `pull_requests`, `pr_files`, `pr_commits` (owned by
 * this module) plus the read-only review/run rollups the PR list shows.
 * Workspace-scoped wherever the caller addresses a PR or repo by id.
 */
export class PullsRepository implements PullsStore {
  constructor(private readonly db: Db) {}

  async findRepo(workspaceId: string, repoId: string): Promise<RepoCoords | undefined> {
    const [repo] = await this.db
      .select({ id: t.repos.id, owner: t.repos.owner, name: t.repos.name })
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, repoId)));
    return repo;
  }

  async findRepoById(repoId: string): Promise<RepoCoords | undefined> {
    const [repo] = await this.db
      .select({ id: t.repos.id, owner: t.repos.owner, name: t.repos.name })
      .from(t.repos)
      .where(eq(t.repos.id, repoId));
    return repo;
  }

  async findPull(workspaceId: string, prId: string): Promise<PullRecord | undefined> {
    const [row] = await this.db
      .select()
      .from(t.pullRequests)
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
    return row ? toPullRecord(row) : undefined;
  }

  async listByRepo(repoId: string): Promise<PullRecord[]> {
    const rows = await this.db
      .select()
      .from(t.pullRequests)
      .where(eq(t.pullRequests.repoId, repoId));
    return rows.map(toPullRecord);
  }

  /**
   * Idempotent import of GitHub's PR list (unique repo_id + number). New PRs are
   * inserted in full; existing ones refresh title/head/status/updatedAt only, so
   * backfilled diff stats and body survive a re-sync.
   */
  async upsertFromGitHub(
    workspaceId: string,
    repoId: string,
    pulls: PrMeta[],
    tx?: TxHandle,
  ): Promise<number> {
    const ex = executor(this.db, tx);
    for (const pr of pulls) {
      await ex
        .insert(t.pullRequests)
        .values({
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
          openedAt: toDate(pr.opened_at),
          updatedAt: toDate(pr.updated_at),
        })
        .onConflictDoUpdate({
          target: [t.pullRequests.repoId, t.pullRequests.number],
          set: {
            title: pr.title,
            headSha: pr.head_sha,
            status: pr.status,
            updatedAt: toDate(pr.updated_at),
          },
        });
    }
    return pulls.length;
  }

  async updateDiffStats(prId: string, stats: DiffStats): Promise<void> {
    await this.db
      .update(t.pullRequests)
      .set({ additions: stats.additions, deletions: stats.deletions, filesCount: stats.filesCount })
      .where(eq(t.pullRequests.id, prId));
  }

  async touchRepoPolled(repoId: string, at: Date, tx?: TxHandle): Promise<void> {
    await executor(this.db, tx)
      .update(t.repos)
      .set({ lastPolledAt: at })
      .where(eq(t.repos.id, repoId));
  }

  /** Latest `review`-kind score per PR (newest first → first seen wins). */
  async latestReviewScores(prIds: string[]): Promise<Map<string, number | null>> {
    const scores = new Map<string, number | null>();
    if (prIds.length === 0) return scores;
    const rows = await this.db
      .select({ prId: t.reviews.prId, score: t.reviews.score })
      .from(t.reviews)
      .where(and(inArray(t.reviews.prId, prIds), eq(t.reviews.kind, 'review')))
      .orderBy(desc(t.reviews.createdAt));
    for (const r of rows) if (!scores.has(r.prId)) scores.set(r.prId, r.score);
    return scores;
  }

  /** Every agent run's cost for these PRs (grouping is a domain helper). */
  async runCosts(prIds: string[]): Promise<{ prId: string | null; costUsd: number | null }[]> {
    if (prIds.length === 0) return [];
    return this.db
      .select({ prId: t.agentRuns.prId, costUsd: t.agentRuns.costUsd })
      .from(t.agentRuns)
      .where(inArray(t.agentRuns.prId, prIds));
  }

  /** Replace a PR's stored files/commits/body/stats with a fresh GitHub detail. */
  async replaceDetail(prId: string, detail: PrDetail, tx?: TxHandle): Promise<void> {
    const ex = executor(this.db, tx);
    await ex.delete(t.prFiles).where(eq(t.prFiles.prId, prId));
    if (detail.files.length > 0) {
      await ex.insert(t.prFiles).values(
        detail.files.map((f) => ({
          prId,
          path: f.path,
          additions: f.additions,
          deletions: f.deletions,
          patch: f.patch ?? null,
        })),
      );
    }
    await ex.delete(t.prCommits).where(eq(t.prCommits.prId, prId));
    if (detail.commits.length > 0) {
      await ex.insert(t.prCommits).values(
        detail.commits.map((c) => ({
          prId,
          sha: c.sha,
          message: c.message,
          author: c.author,
          committedAt: toDate(c.committed_at),
        })),
      );
    }
    await ex
      .update(t.pullRequests)
      .set({
        body: detail.body ?? null,
        additions: detail.additions,
        deletions: detail.deletions,
        filesCount: detail.files_count,
      })
      .where(eq(t.pullRequests.id, prId));
  }

  async listFiles(prId: string): Promise<PrFile[]> {
    const rows = await this.db.select().from(t.prFiles).where(eq(t.prFiles.prId, prId));
    return rows.map((f) => ({
      path: f.path,
      additions: f.additions,
      deletions: f.deletions,
      patch: f.patch ?? null,
    }));
  }

  async listCommits(prId: string): Promise<PrCommit[]> {
    const rows = await this.db.select().from(t.prCommits).where(eq(t.prCommits.prId, prId));
    return rows.map((c) => ({
      sha: c.sha,
      message: c.message,
      author: c.author,
      committed_at: c.committedAt?.toISOString() ?? null,
    }));
  }
}
