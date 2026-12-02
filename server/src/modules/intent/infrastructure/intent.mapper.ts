import type { prIntent } from '../../../db/schema/reviews.js';
import type { IntentSource, PrIntent } from '../domain/intent.js';

type IntentRow = typeof prIntent.$inferSelect;
type IntentColumns = Omit<typeof prIntent.$inferInsert, 'prId' | 'workspaceId'>;

export function toDomain(row: IntentRow): PrIntent {
  return {
    prId: row.prId,
    intent: row.intent,
    inScope: row.inScope,
    outOfScope: row.outOfScope,
    confidence: row.confidence,
    // Only this module writes the column.
    sources: row.sources as IntentSource[],
    conflicts: row.conflicts,
    headSha: row.headSha,
    prHash: row.prHash,
    baseHash: row.baseHash,
    inputHash: row.inputHash,
    provider: row.provider,
    model: row.model,
    tokensIn: row.tokensIn,
    tokensOut: row.tokensOut,
    costUsd: row.costUsd,
    computedAt: row.computedAt,
  };
}

/** Every column but the two keys. */
export function toColumns({ prId: _prId, ...intent }: PrIntent): IntentColumns {
  return intent;
}
