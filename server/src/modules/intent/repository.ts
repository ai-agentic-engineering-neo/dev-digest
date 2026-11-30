import { and, eq } from 'drizzle-orm';
import type { PrIntentRecord } from '@devdigest/shared';
import type { DbOrTx } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { IntentPull, IntentPullFile, IntentRepository, NewPrIntent } from './ports.js';

type PrIntentRow = typeof t.prIntent.$inferSelect;

/** Rows never leave this file. The `intent` column holds the contract's `summary` (D-C). */
function rowToRecord(row: PrIntentRow): PrIntentRecord {
  return {
    pr_id: row.prId,
    head_sha: row.headSha,
    summary: row.intent,
    in_scope: row.inScope,
    out_of_scope: row.outOfScope,
    confidence: row.confidence,
    sources: row.sources,
    missing_context: row.missingContext,
    provider: row.provider,
    model: row.model,
    derived_at: row.derivedAt.toISOString(),
    trace: row.trace ?? null,
  };
}

/** Infrastructure ring: the only code that knows the `pr_intent` table. Reads are workspace-scoped via the PR. */
export class DrizzleIntentRepository implements IntentRepository {
  constructor(private readonly db: DbOrTx) {}

  async findPull(workspaceId: string, prId: string): Promise<IntentPull | null> {
    const [row] = await this.db
      .select({
        id: t.pullRequests.id,
        number: t.pullRequests.number,
        title: t.pullRequests.title,
        body: t.pullRequests.body,
        headSha: t.pullRequests.headSha,
        owner: t.repos.owner,
        name: t.repos.name,
      })
      .from(t.pullRequests)
      .innerJoin(t.repos, eq(t.repos.id, t.pullRequests.repoId))
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
    return row ?? null;
  }

  async listFiles(workspaceId: string, prId: string): Promise<IntentPullFile[]> {
    return this.db
      .select({
        path: t.prFiles.path,
        additions: t.prFiles.additions,
        deletions: t.prFiles.deletions,
        patch: t.prFiles.patch,
      })
      .from(t.prFiles)
      .innerJoin(t.pullRequests, eq(t.pullRequests.id, t.prFiles.prId))
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.prFiles.prId, prId)));
  }

  async get(workspaceId: string, prId: string): Promise<PrIntentRecord | null> {
    const [row] = await this.db
      .select({ intent: t.prIntent })
      .from(t.prIntent)
      .innerJoin(t.pullRequests, eq(t.pullRequests.id, t.prIntent.prId))
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.prIntent.prId, prId)));
    return row ? rowToRecord(row.intent) : null;
  }

  /** Writes only when the PR belongs to the workspace; null otherwise. Check and write share one transaction. */
  async upsert(workspaceId: string, intent: NewPrIntent): Promise<PrIntentRecord | null> {
    const values = {
      intent: intent.summary,
      inScope: intent.inScope,
      outOfScope: intent.outOfScope,
      headSha: intent.headSha,
      confidence: intent.confidence,
      sources: intent.sources,
      missingContext: intent.missingContext,
      provider: intent.provider,
      model: intent.model,
      derivedAt: new Date(),
      trace: intent.trace,
    };
    return this.db.transaction(async (tx) => {
      const [owned] = await tx
        .select({ id: t.pullRequests.id })
        .from(t.pullRequests)
        .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, intent.prId)))
        .for('share'); // hold the PR row until the write commits
      if (!owned) return null;
      const [row] = await tx
        .insert(t.prIntent)
        .values({ prId: intent.prId, ...values })
        .onConflictDoUpdate({ target: t.prIntent.prId, set: values })
        .returning();
      return rowToRecord(row!);
    });
  }

  async syncPullSnapshot(
    workspaceId: string,
    prId: string,
    snapshot: { body: string | null; headSha: string },
  ): Promise<void> {
    await this.db
      .update(t.pullRequests)
      .set({ body: snapshot.body, headSha: snapshot.headSha })
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
  }
}
