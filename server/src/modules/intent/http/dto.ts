import type { PrIntentRecord } from '@devdigest/shared';
import type { PrIntent } from '../domain/intent.js';

export function toIntentDto(intent: PrIntent, stale: boolean): PrIntentRecord {
  return {
    pr_id: intent.prId,
    intent: intent.intent,
    in_scope: intent.inScope,
    out_of_scope: intent.outOfScope,
    confidence: intent.confidence,
    sources: intent.sources,
    conflicts: intent.conflicts,
    head_sha: intent.headSha,
    provider: intent.provider,
    model: intent.model,
    tokens_in: intent.tokensIn,
    tokens_out: intent.tokensOut,
    cost_usd: intent.costUsd,
    computed_at: intent.computedAt.toISOString(),
    stale,
  };
}
