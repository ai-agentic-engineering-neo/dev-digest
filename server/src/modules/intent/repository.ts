import { eq, sql } from 'drizzle-orm';
import type { PrIntentRecord } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { IntentStore, NewIntentRecord } from './ports.js';

type IntentRow = typeof t.prIntent.$inferSelect;

function toRecord(row: IntentRow): PrIntentRecord {
  return {
    pr_id: row.prId,
    intent: row.intent,
    in_scope: row.inScope,
    out_of_scope: row.outOfScope,
    status: row.status,
    change_type: row.changeType,
    confidence: row.confidence,
    sources: row.sources,
    input_hash: row.inputHash,
    head_sha: row.headSha,
    provider: row.provider,
    model: row.model,
    tokens_in: row.tokensIn,
    tokens_out: row.tokensOut,
    cost_usd: row.costUsd,
    total_cost_usd: row.totalCostUsd,
    error: row.error,
    risk_areas: row.riskAreas,
    created_at: row.createdAt.toISOString(),
  };
}

/** M3 intent persistence: the only writer of `pr_intent`. */
export class IntentRepository implements IntentStore {
  constructor(private db: Db) {}

  async get(prId: string): Promise<PrIntentRecord | undefined> {
    const [row] = await this.db.select().from(t.prIntent).where(eq(t.prIntent.prId, prId)).limit(1);
    return row && toRecord(row);
  }

  async save(r: NewIntentRecord): Promise<PrIntentRecord> {
    const values = {
      prId: r.prId,
      intent: r.intent,
      inScope: r.inScope,
      outOfScope: r.outOfScope,
      status: r.status,
      changeType: r.changeType,
      confidence: r.confidence,
      sources: r.sources,
      inputHash: r.inputHash,
      headSha: r.headSha,
      provider: r.provider,
      model: r.model,
      tokensIn: r.tokensIn,
      tokensOut: r.tokensOut,
      costUsd: r.costUsd,
      error: r.error,
      riskAreas: r.riskAreas,
    };
    const { prId: _pk, ...overwrite } = values;
    const [row] = await this.db
      .insert(t.prIntent)
      .values({ ...values, totalCostUsd: r.costUsd ?? 0 })
      .onConflictDoUpdate({
        target: t.prIntent.prId,
        set: {
          ...overwrite,
          totalCostUsd: sql`${t.prIntent.totalCostUsd} + coalesce(excluded.cost_usd, 0)`,
          createdAt: sql`now()`,
        },
      })
      .returning();
    return toRecord(row!);
  }
}
