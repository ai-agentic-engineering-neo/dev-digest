import type { BlastDegradedReason, BlastRadius } from '@devdigest/shared';

/**
 * Structural shape of the repo-intel facade's `BlastResult` that the mapping
 * needs. Declared here (a domain file imports no other module); the facade's
 * own type satisfies it.
 */
export interface BlastResultLike {
  changedSymbols: { file: string; name: string; kind: string }[];
  callers: { file: string; symbol: string; viaSymbol: string; line: number; rank: number }[];
  factsByFile?: Record<string, { endpoints: string[]; crons: string[] }>;
  degraded?: boolean;
  reason?: BlastDegradedReason;
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Map the facade's flat result into the shared `BlastRadius`: callers grouped
 * per changed symbol name, a symbol's own file dropped, endpoints and crons
 * attributed through the caller's file, groups ordered by best caller rank.
 * `limit` is the facade's caller cap; `caller_limit` is set only when the list
 * may have been cut by it.
 */
export function mapBlastResult(result: BlastResultLike, limit: number): BlastRadius {
  const declaring = new Map<string, Set<string>>();
  for (const s of result.changedSymbols) {
    const files = declaring.get(s.name) ?? new Set<string>();
    files.add(s.file);
    declaring.set(s.name, files);
  }

  type Group = {
    callers: Map<string, { name: string; file: string; line: number }>;
    endpoints: Set<string>;
    crons: Set<string>;
    maxRank: number;
  };
  const groups = new Map<string, Group>();
  for (const c of result.callers) {
    if (declaring.get(c.viaSymbol)?.has(c.file)) continue;
    const g: Group = groups.get(c.viaSymbol) ?? {
      callers: new Map(),
      endpoints: new Set(),
      crons: new Set(),
      maxRank: -Infinity,
    };
    groups.set(c.viaSymbol, g);
    const key = `${c.file}:${c.line}`;
    if (!g.callers.has(key)) g.callers.set(key, { name: c.symbol, file: c.file, line: c.line });
    const facts = result.factsByFile?.[c.file];
    for (const e of facts?.endpoints ?? []) g.endpoints.add(e);
    for (const k of facts?.crons ?? []) g.crons.add(k);
    g.maxRank = Math.max(g.maxRank, c.rank);
  }

  const withCallers = [...groups.entries()].sort(
    ([an, a], [bn, b]) => b.maxRank - a.maxRank || byText(an, bn),
  );
  const downstream: BlastRadius['downstream'] = withCallers.map(([symbol, g]) => ({
    symbol,
    callers: [...g.callers.values()],
    endpoints_affected: [...g.endpoints].sort(byText),
    crons_affected: [...g.crons].sort(byText),
  }));
  const bare = [...declaring.keys()].filter((n) => !groups.has(n)).sort(byText);
  for (const symbol of bare) {
    downstream.push({ symbol, callers: [], endpoints_affected: [], crons_affected: [] });
  }

  const callerKeys = new Set<string>();
  const endpoints = new Set<string>();
  const crons = new Set<string>();
  for (const g of groups.values()) {
    for (const k of g.callers.keys()) callerKeys.add(k);
    for (const e of g.endpoints) endpoints.add(e);
    for (const k of g.crons) crons.add(k);
  }

  const out: BlastRadius = {
    changed_symbols: result.changedSymbols.map((s) => ({ name: s.name, file: s.file, kind: s.kind })),
    downstream,
    summary: `${result.changedSymbols.length} symbols · ${callerKeys.size} callers · ${endpoints.size} endpoints · ${crons.size} crons`,
  };
  if (result.degraded !== undefined) out.degraded = result.degraded;
  if (result.reason !== undefined) out.reason = result.reason;
  if (limit > 0 && result.callers.length >= limit) out.caller_limit = limit;
  return out;
}

/** The map for a PR the index cannot answer for: nothing known, `reason` says why. */
export function emptyBlast(reason: BlastDegradedReason): BlastRadius {
  return {
    changed_symbols: [],
    downstream: [],
    summary: '0 symbols · 0 callers · 0 endpoints · 0 crons',
    degraded: true,
    reason,
  };
}
