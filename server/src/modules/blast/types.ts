import type { BlastDegradedReason } from '@devdigest/shared';

/**
 * Structural copy of repo-intel's `BlastResult`: a module may not import another
 * module's files (OA-B1), so the shape the use case reads is declared here.
 */
export interface BlastIndexView {
  changedSymbols: { file: string; name: string; kind: string }[];
  callers: {
    file: string;
    symbol: string;
    viaSymbol: string;
    via: string;
    depth: number;
    line: number;
    rank: number;
  }[];
  impactedEndpoints: string[];
  factsByFile?: Record<string, { endpoints: string[]; crons: string[] }>;
  degraded?: boolean;
  reason?: BlastDegradedReason;
  indexedSha?: string;
}

/** Server-side bounds the mapping reports back to clients. */
export interface BlastLimits {
  maxCallersPerSymbol: number;
  maxDepth: number;
}

/** Minimal logger the service needs. */
export interface BlastLogger {
  info(obj: unknown, msg?: string): void;
}

/** The persisted PR as the blast use cases read it. */
export interface PrScope {
  number: number;
  base: string;
  files: { path: string; additions: number; deletions: number }[];
}
