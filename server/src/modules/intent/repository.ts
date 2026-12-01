import { and, asc, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { IntentEvidenceLevel, IntentRiskArea, IntentSource } from '@devdigest/shared';
import type { IntentPrFile, IntentPull, IntentStore, StoredPrIntent } from './ports.js';

/**
 * Intent Layer data access. The only layer here that touches Drizzle.
 * `getPull` is workspace-scoped; every other read/write is keyed by a PR id the
 * caller has already resolved through it.
 */
export class IntentRepository implements IntentStore {
  constructor(private readonly db: Db) {}

  async getPull(workspaceId: string, prId: string): Promise<IntentPull | undefined> {
    const [row] = await this.db
      .select()
      .from(t.pullRequests)
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
    if (!row) return undefined;
    return {
      id: row.id,
      repoId: row.repoId,
      number: row.number,
      title: row.title,
      body: row.body,
      branch: row.branch,
      base: row.base,
      headSha: row.headSha,
    };
  }

  async getRepo(
    workspaceId: string,
    repoId: string,
  ): Promise<{ owner: string; name: string; defaultBranch: string } | undefined> {
    const [row] = await this.db
      .select({ owner: t.repos.owner, name: t.repos.name, defaultBranch: t.repos.defaultBranch })
      .from(t.repos)
      .where(and(eq(t.repos.id, repoId), eq(t.repos.workspaceId, workspaceId)));
    return row;
  }

  async getPrFiles(prId: string): Promise<IntentPrFile[]> {
    const rows = await this.db.select().from(t.prFiles).where(eq(t.prFiles.prId, prId));
    return rows.map((r) => ({
      path: r.path,
      additions: r.additions,
      deletions: r.deletions,
      patch: r.patch,
    }));
  }

  async getPrCommits(prId: string): Promise<{ sha: string; message: string }[]> {
    const rows = await this.db
      .select({ sha: t.prCommits.sha, message: t.prCommits.message })
      .from(t.prCommits)
      .where(eq(t.prCommits.prId, prId))
      .orderBy(asc(t.prCommits.committedAt));
    return rows;
  }

  async getIntent(prId: string): Promise<StoredPrIntent | undefined> {
    const [row] = await this.db.select().from(t.prIntent).where(eq(t.prIntent.prId, prId));
    if (!row) return undefined;
    return {
      intent: row.intent,
      in_scope: row.inScope,
      out_of_scope: row.outOfScope,
      risk_areas: row.riskAreas as IntentRiskArea[],
      head_sha: row.headSha,
      input_hash: row.inputHash,
      evidence_level: row.evidenceLevel as IntentEvidenceLevel | null,
      model_confidence: row.modelConfidence,
      sources: row.sources as unknown as IntentSource[],
      provider: row.provider,
      model: row.model,
      cost_usd: row.costUsd,
      generated_at: row.generatedAt,
    };
  }

  async upsertIntent(prId: string, v: StoredPrIntent): Promise<void> {
    const values = {
      intent: v.intent,
      inScope: v.in_scope,
      outOfScope: v.out_of_scope,
      riskAreas: v.risk_areas,
      headSha: v.head_sha,
      inputHash: v.input_hash,
      evidenceLevel: v.evidence_level,
      modelConfidence: v.model_confidence,
      sources: v.sources as unknown as Array<Record<string, unknown>>,
      provider: v.provider,
      model: v.model,
      costUsd: v.cost_usd,
      generatedAt: v.generated_at,
    };
    await this.db
      .insert(t.prIntent)
      .values({ prId, ...values })
      .onConflictDoUpdate({ target: t.prIntent.prId, set: values });
  }
}
