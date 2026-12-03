import type {
  BlastCallerHop,
  BlastDegradedReason,
  BlastDownstream,
  BlastRadiusResponse,
  BlastStats,
  PrFileTouch,
  PrHistory,
} from '@devdigest/shared';
import type { BlastIndexView, BlastLimits } from './types.js';

/** Unique file paths of a PR, in file order. */
export function changedPaths(files: { path: string }[]): string[] {
  return [...new Set(files.map((f) => f.path))];
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** One-line summary built from numbers only (no model). */
export function blastSummary(stats: BlastStats, reason: BlastDegradedReason | null): string {
  const indirect = stats.indirect_callers > 0 ? ` (${stats.indirect_callers} indirect)` : '';
  const base =
    `${plural(stats.symbols, 'symbol')} changed → ${plural(stats.callers, 'caller')}${indirect}, ` +
    `${plural(stats.endpoints, 'endpoint')}, ${plural(stats.crons, 'cron')}`;
  return reason ? `${base} (index degraded: ${reason})` : base;
}

/** Flat repo-intel callers → the grouped, capped, ordered response the UI and MCP show. */
export function toBlastRadius(index: BlastIndexView, limits: BlastLimits): BlastRadiusResponse {
  const declFilesByName = new Map<string, Set<string>>();
  for (const s of index.changedSymbols) {
    const files = declFilesByName.get(s.name);
    if (files) files.add(s.file);
    else declFilesByName.set(s.name, new Set([s.file]));
  }

  const groups = new Map<string, BlastIndexView['callers']>();
  for (const c of index.callers) {
    if (declFilesByName.get(c.viaSymbol)?.has(c.file)) continue;
    if (c.depth > limits.maxDepth) continue;
    const arr = groups.get(c.viaSymbol);
    if (arr) arr.push(c);
    else groups.set(c.viaSymbol, [c]);
  }

  const facts = index.factsByFile ?? {};
  const downstream: BlastDownstream[] = [];
  const allEndpoints = new Set<string>();
  const allCrons = new Set<string>();
  const keptFiles = new Set<string>();

  for (const [symbol, rows] of groups) {
    const kept = [...rows]
      .sort((a, b) => a.depth - b.depth || b.rank - a.rank || a.file.localeCompare(b.file) || a.line - b.line)
      .slice(0, limits.maxCallersPerSymbol);
    if (kept.length === 0) continue;
    const callers: BlastCallerHop[] = kept.map((c) => ({
      name: c.symbol,
      file: c.file,
      line: c.line,
      depth: c.depth,
      via: c.via,
    }));
    const endpoints = new Set<string>();
    const crons = new Set<string>();
    for (const c of kept) {
      keptFiles.add(c.file);
      const f = facts[c.file];
      if (!f) continue;
      for (const e of f.endpoints) endpoints.add(e);
      for (const k of f.crons) crons.add(k);
    }
    for (const e of endpoints) allEndpoints.add(e);
    for (const k of crons) allCrons.add(k);
    downstream.push({
      symbol,
      callers,
      endpoints_affected: [...endpoints],
      crons_affected: [...crons],
      rank: Math.max(...kept.map((c) => c.rank)),
    });
  }
  downstream.sort((a, b) => b.rank - a.rank || b.callers.length - a.callers.length || a.symbol.localeCompare(b.symbol));

  const seenSym = new Set<string>();
  const changed_symbols: BlastRadiusResponse['changed_symbols'] = [];
  for (const s of index.changedSymbols) {
    const key = `${s.name}\u0000${s.file}`;
    if (seenSym.has(key)) continue;
    seenSym.add(key);
    changed_symbols.push({ name: s.name, file: s.file, kind: s.kind });
  }

  const facts_by_file: BlastRadiusResponse['facts_by_file'] = {};
  for (const file of keptFiles) {
    const f = facts[file];
    if (f && (f.endpoints.length > 0 || f.crons.length > 0)) {
      facts_by_file[file] = { endpoints: f.endpoints, crons: f.crons };
    }
  }

  const stats: BlastStats = {
    symbols: changed_symbols.length,
    callers: downstream.reduce((n, d) => n + d.callers.length, 0),
    indirect_callers: downstream.reduce((n, d) => n + d.callers.filter((c) => c.depth > 1).length, 0),
    endpoints: allEndpoints.size,
    crons: allCrons.size,
  };
  const degraded = index.degraded === true;
  const reason: BlastDegradedReason | null = degraded ? (index.reason ?? 'no_data') : null;

  return {
    changed_symbols,
    downstream,
    summary: blastSummary(stats, reason),
    stats,
    degraded,
    reason,
    ref: index.indexedSha || null,
    max_callers_per_symbol: limits.maxCallersPerSymbol,
    max_depth: limits.maxDepth,
    facts_by_file,
  };
}

/** Paths to ask GitHub about: the biggest changes first, then by path. */
export function pickHistoryPaths(
  files: { path: string; additions: number; deletions: number }[],
  max: number,
): string[] {
  return [...files]
    .sort((a, b) => b.additions + b.deletions - (a.additions + a.deletions) || a.path.localeCompare(b.path))
    .slice(0, max)
    .map((f) => f.path);
}

/** Group (PR, path) touches by PR; drop the current PR; most overlap first, then newest. */
export function buildPrHistory(touches: PrFileTouch[], currentPrNumber: number, max: number): PrHistory {
  const byPr = new Map<string, { t: PrFileTouch; files: Set<string> }>();
  for (const t of touches) {
    if (t.number === currentPrNumber) continue;
    const entry = byPr.get(String(t.number));
    if (entry) entry.files.add(t.path);
    else byPr.set(String(t.number), { t, files: new Set([t.path]) });
  }
  const history = [...byPr.values()]
    .map(({ t, files }) => ({
      pr_number: t.number,
      title: t.title,
      merged_at: t.mergedAt,
      author: t.author,
      files_overlap: [...files].sort(),
      notes: '',
    }))
    .sort((a, b) => b.files_overlap.length - a.files_overlap.length || b.merged_at.localeCompare(a.merged_at))
    .slice(0, max);
  return { history };
}
