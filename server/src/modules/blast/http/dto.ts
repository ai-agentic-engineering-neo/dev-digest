import type { BlastRadius } from '@devdigest/shared';
import type { BlastMap } from '../domain/blast-map.js';

export function toBlastDto(map: BlastMap): BlastRadius {
  return {
    changed_symbols: map.changedSymbols.map((s) => ({ name: s.name, file: s.file, kind: s.kind })),
    downstream: map.downstream.map((g) => ({
      symbol: g.symbol,
      callers: g.callers.map((c) => ({ name: c.name, file: c.file, line: c.line })),
      endpoints_affected: g.endpoints,
      crons_affected: g.crons,
      rank: g.rank,
    })),
    summary: map.summary,
    degraded: map.degraded,
    ...(map.reason ? { reason: map.reason } : {}),
    ...(map.indexedSha !== undefined ? { indexed_sha: map.indexedSha } : {}),
  };
}
