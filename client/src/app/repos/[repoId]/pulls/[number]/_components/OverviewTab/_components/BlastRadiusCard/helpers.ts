import type { BlastCaller, BlastDegradedReason, BlastRadius } from "@devdigest/shared";
import { githubBlobUrl } from "@/lib/github-urls";
import { DEFAULT_OPEN_INDEX, REASON_KEY, UNKNOWN_REASON_KEY } from "./constants";

export interface BlastStats {
  symbols: number;
  callers: number;
  endpoints: number;
  crons: number;
}

/** Same counting rule as the server summary: unique `file:line`, unique endpoints and crons. */
export function blastStats(blast: BlastRadius): BlastStats {
  const callers = new Set<string>();
  const endpoints = new Set<string>();
  const crons = new Set<string>();
  for (const d of blast.downstream) {
    for (const c of d.callers) callers.add(callerLabel(c));
    for (const e of d.endpoints_affected) endpoints.add(e);
    for (const k of d.crons_affected) crons.add(k);
  }
  return {
    symbols: blast.changed_symbols.length,
    callers: callers.size,
    endpoints: endpoints.size,
    crons: crons.size,
  };
}

/** True when at least one changed symbol has a caller. */
export function hasDownstream(blast: BlastRadius): boolean {
  return blast.downstream.some((d) => d.callers.length > 0);
}

/** The symbols that have at least one caller, in server (rank) order. */
export function impactedSymbols(blast: BlastRadius): BlastRadius["downstream"] {
  return blast.downstream.filter((d) => d.callers.length > 0);
}

/** How many changed symbols have no caller (folded into one line instead of empty sections). */
export function quietSymbolCount(blast: BlastRadius): number {
  return blast.downstream.length - impactedSymbols(blast).length;
}

/** Message key (under `blast`) for a degraded reason. */
export function reasonKey(reason?: BlastDegradedReason): string {
  return reason ? (REASON_KEY[reason] ?? UNKNOWN_REASON_KEY) : UNKNOWN_REASON_KEY;
}

export function callerLabel(caller: BlastCaller): string {
  return `${caller.file}:${caller.line}`;
}

/** GitHub line link at the PR head, or null when the repo name is unknown. */
export function callerHref(repoFullName: string | null, headSha: string, caller: BlastCaller): string | null {
  return repoFullName ? githubBlobUrl(repoFullName, headSha, caller.file, caller.line) : null;
}

/** The cap the server applied, or null when the list was not cut. */
export function callerLimit(blast: BlastRadius): number | null {
  return blast.caller_limit ?? null;
}

/** Whether the symbol section at `index` starts expanded. */
export function isDefaultOpen(index: number): boolean {
  return index === DEFAULT_OPEN_INDEX;
}
