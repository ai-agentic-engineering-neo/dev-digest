import type {
  IntentConfidence,
  IntentRiskArea,
  IntentSource,
  PrIntentRecord,
} from '@devdigest/shared';

/** A persisted intent (camelCase domain view of `pr_intent`). */
export interface StoredIntent {
  prId: string;
  intent: string;
  inScope: string[];
  outOfScope: string[];
  headSha: string;
  provider: string;
  model: string;
  promptVersion: number;
  riskAreas: IntentRiskArea[];
  confidence: IntentConfidence;
  inferred: boolean;
  sources: IntentSource[];
  warnings: string[];
  tokensIn: number;
  tokensOut: number;
  /** null = unknown price. */
  costUsd: number | null;
  durationMs: number;
  computedAt: Date;
}

/** A plan/spec link: where it may live (candidates are tried in order). */
export interface DocRef {
  display: string;
  candidates: { path: string; ref: string | 'head' }[];
}

/** An issue of the same repo that the PR refers to. */
export interface TicketRef {
  number: number;
  strength: 'closing' | 'linked' | 'branch';
}

/** A repo-intel symbol row, as far as intent needs it. */
export interface SymbolCandidate {
  file: string;
  name: string;
  kind: string;
  exported: boolean;
  startLine: number;
  endLine: number;
}

export interface IntentLogger {
  info: (obj: unknown, msg?: string) => void;
  warn: (obj: unknown, msg?: string) => void;
}

export interface EnsureResult {
  record: PrIntentRecord;
  cached: boolean;
}
