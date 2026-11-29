import type * as t from '../../../db/schema.js';
import type { Convention } from '../domain/convention.js';

/** The evidence columns are nullable in the schema; this module always writes them. */
export function toConvention(row: typeof t.conventions.$inferSelect): Convention {
  return {
    id: row.id,
    rule: row.rule,
    category: row.category,
    evidencePath: row.evidencePath ?? '',
    evidenceSnippet: row.evidenceSnippet ?? '',
    startLine: row.startLine ?? 0,
    endLine: row.endLine ?? 0,
    evidenceSha: row.evidenceSha,
    confidence: row.confidence ?? 0,
    status: row.status,
    accepted: row.status === 'accepted',
  };
}
