import { and, eq } from 'drizzle-orm';
import type { PrStatus, PullRef } from '@devdigest/shared';
import type { DbOrTx } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { PullsRepository } from './ports.js';

type PullRefRow = Pick<
  typeof t.pullRequests.$inferSelect,
  'id' | 'repoId' | 'number' | 'title' | 'author' | 'headSha' | 'status'
>;

/** Rows never leave this file. */
function rowToPullRef(row: PullRefRow): PullRef {
  return {
    id: row.id,
    repo_id: row.repoId,
    number: row.number,
    title: row.title,
    author: row.author,
    head_sha: row.headSha,
    // Stored GitHub state (open/merged/closed; seeds use needs_review). The
    // response schema rejects anything outside PrStatus.
    status: row.status as PrStatus,
  };
}

/** Infrastructure ring: PR lookups. Every query is workspace-scoped. */
export class DrizzlePullsRepository implements PullsRepository {
  constructor(private readonly db: DbOrTx) {}

  async repoExists(workspaceId: string, repoId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: t.repos.id })
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, repoId)))
      .limit(1);
    return row !== undefined;
  }

  async findByNumber(workspaceId: string, repoId: string, number: number): Promise<PullRef | null> {
    // (repo_id, number) is covered by the unique index pr_repo_number_uq.
    const [row] = await this.db
      .select({
        id: t.pullRequests.id,
        repoId: t.pullRequests.repoId,
        number: t.pullRequests.number,
        title: t.pullRequests.title,
        author: t.pullRequests.author,
        headSha: t.pullRequests.headSha,
        status: t.pullRequests.status,
      })
      .from(t.pullRequests)
      .where(
        and(
          eq(t.pullRequests.workspaceId, workspaceId),
          eq(t.pullRequests.repoId, repoId),
          eq(t.pullRequests.number, number),
        ),
      )
      .limit(1);
    return row ? rowToPullRef(row) : null;
  }
}
