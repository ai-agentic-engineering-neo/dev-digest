import { and, eq } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { FindingLocationRow, SmartDiffInputFile } from './domain.js';
import type { SmartDiffRepository } from './ports.js';

/** Infrastructure ring: read-only queries over a PR's files and its review findings. */
export class DrizzleSmartDiffRepository implements SmartDiffRepository {
  constructor(private readonly db: DbOrTx) {}

  async findPull(workspaceId: string, prId: string) {
    const [row] = await this.db
      .select({ id: t.pullRequests.id })
      .from(t.pullRequests)
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
    return row ?? null;
  }

  async listFiles(workspaceId: string, prId: string): Promise<SmartDiffInputFile[]> {
    return this.db
      .select({ path: t.prFiles.path, additions: t.prFiles.additions, deletions: t.prFiles.deletions })
      .from(t.prFiles)
      .innerJoin(t.pullRequests, eq(t.prFiles.prId, t.pullRequests.id))
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.prFiles.prId, prId)));
  }

  async listFindingRows(workspaceId: string, prId: string): Promise<FindingLocationRow[]> {
    // LEFT JOIN: a latest review without findings must still hide that agent's older review (Rule L).
    const rows = await this.db
      .select({
        reviewId: t.reviews.id,
        agentId: t.reviews.agentId,
        reviewCreatedAt: t.reviews.createdAt,
        file: t.findings.file,
        startLine: t.findings.startLine,
        dismissedAt: t.findings.dismissedAt,
      })
      .from(t.reviews)
      .leftJoin(t.findings, eq(t.findings.reviewId, t.reviews.id))
      .where(and(eq(t.reviews.prId, prId), eq(t.reviews.workspaceId, workspaceId), eq(t.reviews.kind, 'review')));
    return rows.map((r) => ({
      reviewId: r.reviewId,
      agentId: r.agentId,
      reviewCreatedAt: r.reviewCreatedAt,
      file: r.file,
      startLine: r.startLine,
      dismissed: r.dismissedAt !== null,
    }));
  }
}
