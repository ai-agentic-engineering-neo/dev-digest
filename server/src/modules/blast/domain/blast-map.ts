/**
 * Blast domain: turns the flat repo-intel answer (callers carry `viaSymbol`) into per-symbol
 * `downstream` groups and the one-line summary. Pure: no I/O, no framework, no shared contracts.
 */

export type DegradedReason =
  | 'flag_off'
  | 'index_failed'
  | 'index_partial'
  | 'repo_too_large'
  | 'no_data';

export interface ChangedSymbol {
  file: string;
  name: string;
  kind: string;
}

export interface CallerRow {
  file: string;
  /** Name of the function that contains the call. */
  symbol: string;
  /** The changed symbol this caller reaches. */
  viaSymbol: string;
  line: number;
  rank: number;
}

/** What the repo-intel facade returns, as far as blast needs it. */
export interface FlatBlast {
  changedSymbols: ChangedSymbol[];
  callers: CallerRow[];
  impactedEndpoints: string[];
  factsByFile?: Record<string, { endpoints: string[]; crons: string[] }>;
  degraded?: boolean;
  reason?: DegradedReason;
  indexedSha?: string;
}

export interface Caller {
  name: string;
  file: string;
  line: number;
}

export interface Downstream {
  symbol: string;
  callers: Caller[];
  endpoints: string[];
  crons: string[];
  /** Highest rank among the group's callers. */
  rank: number;
}

export interface BlastMap {
  changedSymbols: ChangedSymbol[];
  downstream: Downstream[];
  summary: string;
  degraded: boolean;
  reason?: DegradedReason;
  indexedSha?: string;
}

export interface BlastCounts {
  symbols: number;
  callers: number;
  endpoints: number;
  crons: number;
}

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

export function formatBlastSummary(c: BlastCounts): string {
  return [
    plural(c.symbols, 'changed symbol'),
    plural(c.callers, 'caller'),
    plural(c.endpoints, 'endpoint'),
    plural(c.crons, 'cron'),
  ].join(' · ');
}

export function mapBlast(flat: FlatBlast): BlastMap {
  // Files that declare each symbol name: a call from there is not a caller.
  const declFiles = new Map<string, Set<string>>();
  for (const s of flat.changedSymbols) {
    const files = declFiles.get(s.name);
    if (files) files.add(s.file);
    else declFiles.set(s.name, new Set([s.file]));
  }

  // Map keeps insertion order: the order in which the facade first mentions a symbol.
  const groups = new Map<string, { callers: Caller[]; seen: Set<string>; rank: number }>();
  for (const c of flat.callers) {
    if (declFiles.get(c.viaSymbol)?.has(c.file)) continue;
    let group = groups.get(c.viaSymbol);
    if (!group) {
      group = { callers: [], seen: new Set(), rank: c.rank };
      groups.set(c.viaSymbol, group);
    }
    const key = `${c.file}:${c.line}`;
    if (group.seen.has(key)) continue;
    group.seen.add(key);
    group.callers.push({ name: c.symbol, file: c.file, line: c.line });
    if (c.rank > group.rank) group.rank = c.rank;
  }

  const downstream: Downstream[] = [];
  const allEndpoints = new Set<string>();
  const allCrons = new Set<string>();
  let callerCount = 0;
  for (const [symbol, { callers, rank }] of groups) {
    const endpoints = new Set<string>();
    const crons = new Set<string>();
    for (const caller of callers) {
      const facts = flat.factsByFile?.[caller.file];
      if (!facts) continue;
      for (const e of facts.endpoints) endpoints.add(e);
      for (const k of facts.crons) crons.add(k);
    }
    for (const e of endpoints) allEndpoints.add(e);
    for (const k of crons) allCrons.add(k);
    callerCount += callers.length;
    downstream.push({ symbol, callers, endpoints: [...endpoints], crons: [...crons], rank });
  }
  // Highest rank first; equal ranks by name, so the order does not depend on the facade.
  downstream.sort((a, b) => b.rank - a.rank || (a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0));

  return {
    changedSymbols: flat.changedSymbols,
    downstream,
    summary: formatBlastSummary({
      symbols: flat.changedSymbols.length,
      callers: callerCount,
      endpoints: allEndpoints.size,
      crons: allCrons.size,
    }),
    degraded: flat.degraded ?? false,
    ...(flat.reason ? { reason: flat.reason } : {}),
    ...(flat.indexedSha !== undefined ? { indexedSha: flat.indexedSha } : {}),
  };
}
