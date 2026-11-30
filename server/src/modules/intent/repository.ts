import { eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { IntentStore } from './ports.js';
import type { StoredIntent } from './types.js';

type IntentRow = typeof t.prIntent.$inferSelect;

/** Row → domain record. Infrastructure-side mapper: the row type stops here. */
function toStoredIntent(row: IntentRow): StoredIntent {
  return {
    prId: row.prId,
    intent: row.intent,
    inScope: row.inScope,
    outOfScope: row.outOfScope,
    headSha: row.headSha,
    provider: row.provider,
    model: row.model,
    promptVersion: row.promptVersion,
    riskAreas: row.riskAreas,
    confidence: row.confidence,
    inferred: row.inferred,
    sources: row.sources,
    warnings: row.warnings,
    tokensIn: row.tokensIn,
    tokensOut: row.tokensOut,
    costUsd: row.costUsd,
    durationMs: row.durationMs,
    computedAt: row.computedAt,
  };
}

/** intent — data access for `pr_intent` (owned by this module). One current row per PR. */
export class IntentRepository implements IntentStore {
  constructor(private readonly db: Db) {}

  async find(prId: string): Promise<StoredIntent | undefined> {
    const [row] = await this.db.select().from(t.prIntent).where(eq(t.prIntent.prId, prId)).limit(1);
    return row ? toStoredIntent(row) : undefined;
  }

  async save(row: Omit<StoredIntent, 'computedAt'>): Promise<StoredIntent> {
    const [saved] = await this.db
      .insert(t.prIntent)
      .values(row)
      .onConflictDoUpdate({
        target: t.prIntent.prId,
        set: {
          intent: row.intent,
          inScope: row.inScope,
          outOfScope: row.outOfScope,
          headSha: row.headSha,
          provider: row.provider,
          model: row.model,
          promptVersion: row.promptVersion,
          riskAreas: row.riskAreas,
          confidence: row.confidence,
          inferred: row.inferred,
          sources: row.sources,
          warnings: row.warnings,
          tokensIn: row.tokensIn,
          tokensOut: row.tokensOut,
          costUsd: row.costUsd,
          durationMs: row.durationMs,
          computedAt: new Date(),
        },
      })
      .returning();
    return toStoredIntent(saved!);
  }
}
