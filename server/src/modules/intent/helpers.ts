import type { IntentSource, PrFile, PrIntentRecord, UnifiedDiff } from '@devdigest/shared';
import { MAX_CHANGED_SYMBOLS } from './constants.js';
import type { StoredIntent, SymbolCandidate } from './types.js';

/** The cache key of an intent: head commit + model + prompt version. */
export interface IntentCacheKey {
  headSha: string;
  provider: string;
  model: string;
  promptVersion: number;
}

/** True when the stored intent was computed for a different head, model or prompt version. */
export function isIntentStale(stored: StoredIntent, key: IntentCacheKey): boolean {
  return (
    stored.headSha !== key.headSha ||
    stored.provider !== key.provider ||
    stored.model !== key.model ||
    stored.promptVersion !== key.promptVersion
  );
}

/** Stored row → API record (snake_case, ISO timestamp). */
export function toPrIntentRecord(stored: StoredIntent, stale: boolean): PrIntentRecord {
  return {
    pr_id: stored.prId,
    intent: stored.intent,
    in_scope: stored.inScope,
    out_of_scope: stored.outOfScope,
    risk_areas: stored.riskAreas,
    confidence: stored.confidence,
    inferred: stored.inferred,
    head_sha: stored.headSha,
    provider: stored.provider,
    model: stored.model,
    prompt_version: stored.promptVersion,
    sources: stored.sources,
    warnings: stored.warnings,
    tokens_in: stored.tokensIn,
    tokens_out: stored.tokensOut,
    cost_usd: stored.costUsd,
    duration_ms: stored.durationMs,
    computed_at: stored.computedAt.toISOString(),
    stale,
  };
}

/**
 * Symbols whose line range overlaps a changed line of the diff, as
 * `"<file>: <name> (<kind>)"`. Without a diff only exported symbols qualify.
 */
export function selectChangedSymbols(rows: SymbolCandidate[], diff: UnifiedDiff | null): string[] {
  const changed = new Map<string, Set<number>>();
  if (diff) {
    for (const f of diff.files) {
      const lines = new Set<number>();
      for (const h of f.hunks) for (const n of h.newLineNumbers) lines.add(n);
      changed.set(f.path, lines);
    }
  }
  const out: string[] = [];
  for (const r of rows) {
    let hit: boolean;
    if (diff) {
      const lines = changed.get(r.file);
      hit = false;
      if (lines) {
        for (let n = r.startLine; n <= r.endLine; n += 1) {
          if (lines.has(n)) {
            hit = true;
            break;
          }
        }
      }
    } else {
      hit = r.exported;
    }
    if (hit) out.push(`${r.file}: ${r.name} (${r.kind})`);
    if (out.length >= MAX_CHANGED_SYMBOLS) break;
  }
  return out;
}

/** Same layout the review diff loader builds from persisted patches (no parsing). */
export function patchesToDiffText(files: PrFile[]): string {
  const parts: string[] = [];
  for (const f of files) {
    if (!f.patch) continue;
    parts.push(`diff --git a/${f.path} b/${f.path}`);
    parts.push(`--- a/${f.path}`);
    parts.push(`+++ b/${f.path}`);
    parts.push(f.patch);
  }
  return parts.join('\n');
}

/** First non-empty line of a commit message. */
export function firstLine(msg: string): string {
  return msg.split('\n').find((l) => l.trim().length > 0)?.trim() ?? '';
}

/** Distinct kinds of the sources the model actually used, for log lines (no content). */
export function summarizeSourcesForLog(sources: IntentSource[]): string {
  const kinds = [...new Set(sources.filter((s) => s.status === 'used').map((s) => s.kind))];
  return kinds.length > 0 ? kinds.join(', ') : 'none';
}
