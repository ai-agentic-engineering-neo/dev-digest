import { and, eq } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { Intent } from '@devdigest/shared';
import type { PullRow } from '../../../db/rows.js';

// ---- PR lookup (workspace-scoped) -----------------------------------------

export async function getPull(
  db: Db,
  workspaceId: string,
  prId: string,
): Promise<PullRow | undefined> {
  const [row] = await db
    .select()
    .from(t.pullRequests)
    .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
  return row;
}

export async function getRepo(
  db: Db,
  repoId: string,
): Promise<typeof t.repos.$inferSelect | undefined> {
  const [row] = await db.select().from(t.repos).where(eq(t.repos.id, repoId));
  return row;
}

export async function getPrFiles(
  db: Db,
  prId: string,
): Promise<(typeof t.prFiles.$inferSelect)[]> {
  return db.select().from(t.prFiles).where(eq(t.prFiles.prId, prId));
}

export async function getPrCommits(
  db: Db,
  prId: string,
): Promise<(typeof t.prCommits.$inferSelect)[]> {
  return db.select().from(t.prCommits).where(eq(t.prCommits.prId, prId));
}

/**
 * Record the commit a review just ran against, so the PR list can derive
 * `reviewed` vs `needs_review` (head moved since the last review) vs `stale`.
 */
export async function markReviewed(db: Db, prId: string, sha: string): Promise<void> {
  await db
    .update(t.pullRequests)
    .set({ lastReviewedSha: sha })
    .where(eq(t.pullRequests.id, prId));
}

// ---- intent ---------------------------------------------------------------

/** Observability meta captured at extraction time. */
export interface IntentMeta {
  model: string;
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
  extractedAt: Date;
}

/**
 * Upsert the extracted intent for a PR (insert or replace by prId PK).
 * All new v2 observability fields are optional — if `meta` is omitted they
 * are written as NULL (backward-compatible with callers that don't have meta).
 */
export async function upsertIntent(
  db: Db,
  prId: string,
  intent: Intent,
  meta?: IntentMeta,
): Promise<void> {
  const values = {
    prId,
    summary: intent.summary,
    inScope: intent.in_scope,
    outOfScope: intent.out_of_scope,
    inScopePaths: intent.in_scope_paths ?? null,
    outOfScopePaths: intent.out_of_scope_paths ?? null,
    changeType: intent.change_type ?? null,
    acceptanceCriteria: intent.acceptance_criteria ?? null,
    confidence: intent.confidence ?? null,
    confidenceReasoning: intent.confidence_reasoning ?? null,
    sparse: intent.sparse ?? null,
    model: meta?.model ?? null,
    tokensIn: meta?.tokensIn ?? null,
    tokensOut: meta?.tokensOut ?? null,
    costUsd: meta?.costUsd ?? null,
    extractedAt: meta?.extractedAt ?? null,
  };

  await db
    .insert(t.prIntent)
    .values(values)
    .onConflictDoUpdate({
      target: t.prIntent.prId,
      set: {
        summary: values.summary,
        inScope: values.inScope,
        outOfScope: values.outOfScope,
        inScopePaths: values.inScopePaths,
        outOfScopePaths: values.outOfScopePaths,
        changeType: values.changeType,
        acceptanceCriteria: values.acceptanceCriteria,
        confidence: values.confidence,
        confidenceReasoning: values.confidenceReasoning,
        sparse: values.sparse,
        model: values.model,
        tokensIn: values.tokensIn,
        tokensOut: values.tokensOut,
        costUsd: values.costUsd,
        extractedAt: values.extractedAt,
      },
    });
}

/**
 * Get the persisted intent for a PR. Returns undefined if none exists.
 * Null DB columns → optional fields absent from the returned Intent object.
 */
export async function getIntent(db: Db, prId: string): Promise<Intent | undefined> {
  const [row] = await db.select().from(t.prIntent).where(eq(t.prIntent.prId, prId));
  if (!row) return undefined;

  const intent: Intent = {
    summary: row.summary,
    in_scope: row.inScope,
    out_of_scope: row.outOfScope,
  };

  // Map optional columns back — only include if non-null (keeps the shape clean)
  if (row.inScopePaths !== null) intent.in_scope_paths = row.inScopePaths;
  if (row.outOfScopePaths !== null) intent.out_of_scope_paths = row.outOfScopePaths;
  if (row.changeType !== null) intent.change_type = row.changeType;
  if (row.acceptanceCriteria !== null) intent.acceptance_criteria = row.acceptanceCriteria;
  if (row.confidence !== null) intent.confidence = row.confidence as Intent['confidence'];
  if (row.confidenceReasoning !== null) intent.confidence_reasoning = row.confidenceReasoning;
  if (row.sparse !== null) intent.sparse = row.sparse;

  return intent;
}
