import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { SmartDiffReader } from '../application/ports.js';
import type { ChangedFile, ReviewFindings } from '../domain/smart-diff.js';

export class DrizzleSmartDiffReader implements SmartDiffReader {
  constructor(private readonly db: Db) {}

  async pullExists(workspaceId: string, prId: string): Promise<boolean> {
    const rows = await this.db
      .select({ id: t.pullRequests.id })
      .from(t.pullRequests)
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
    return rows.length > 0;
  }

  async listFiles(workspaceId: string, prId: string): Promise<ChangedFile[]> {
    return this.db
      .select({
        path: t.prFiles.path,
        additions: t.prFiles.additions,
        deletions: t.prFiles.deletions,
      })
      .from(t.prFiles)
      .innerJoin(t.pullRequests, eq(t.pullRequests.id, t.prFiles.prId))
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.prFiles.prId, prId)))
      .orderBy(asc(t.prFiles.path));
  }

  async listReviewFindings(workspaceId: string, prId: string): Promise<ReviewFindings[]> {
    const reviews = await this.db
      .select({ id: t.reviews.id, agentId: t.reviews.agentId, kind: t.reviews.kind })
      .from(t.reviews)
      .where(and(eq(t.reviews.workspaceId, workspaceId), eq(t.reviews.prId, prId)))
      .orderBy(desc(t.reviews.createdAt));
    if (reviews.length === 0) return [];
    const findings = await this.db
      .select({
        reviewId: t.findings.reviewId,
        file: t.findings.file,
        startLine: t.findings.startLine,
        dismissedAt: t.findings.dismissedAt,
      })
      .from(t.findings)
      .where(inArray(t.findings.reviewId, reviews.map((r) => r.id)));
    return reviews.map((r) => ({
      agentId: r.agentId,
      kind: r.kind,
      findings: findings
        .filter((f) => f.reviewId === r.id)
        .map((f) => ({ file: f.file, startLine: f.startLine, dismissed: f.dismissedAt !== null })),
    }));
  }
}
