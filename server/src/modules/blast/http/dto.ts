import type { BlastRadius, PrHistory } from '@devdigest/shared';
import type { BlastMap } from '../domain/blast-map.js';
import type { PriorPull } from '../domain/prior-pulls.js';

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

/** `notes` is for an LLM summary; this route has none. */
export function toPrHistoryDto(pulls: PriorPull[]): PrHistory {
  return {
    history: pulls.map((p) => ({
      pr_number: p.number,
      title: p.title,
      merged_at: p.mergedAt,
      author: p.author,
      files_overlap: p.filesOverlap,
      notes: '',
    })),
  };
}
