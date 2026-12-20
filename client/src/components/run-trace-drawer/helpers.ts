import type { LogLine } from "@devdigest/ui";
import type { IntentConfidence, RunIntentTrace, RunTrace, SpecReadStatus } from "@devdigest/shared";
import { formatCost } from "@/lib/format-cost";
import { formatTokenPair } from "@/lib/token-pair";

interface RawEvent {
  t: string;
  kind: string;
  msg: string;
}

/** Map run-bus events to the LiveLogStream LogLine shape. */
export function eventsToLog(events: RawEvent[]): LogLine[] {
  return events.map((e) => ({ t: e.t, k: e.kind as LogLine["k"], m: e.msg }));
}

/** Map a persisted trace's log to the LiveLogStream LogLine shape. */
export function traceLog(trace: RunTrace | undefined): LogLine[] {
  return trace?.log.map((l) => ({ t: l.t, k: l.kind as LogLine["k"], m: l.msg })) ?? [];
}

/** Seconds-formatted duration. */
export function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

/** Token in→out summary (e.g. "12k→1.5k"). */
export function formatTokens(tokensIn: number, tokensOut: number): string {
  return `${(tokensIn / 1000).toFixed(0)}k→${(tokensOut / 1000).toFixed(1)}k`;
}

/** Message key under `trace.intent` for the Configuration row of the intent step. */
export type IntentTraceKey =
  | "cached"
  | "cachedNoConfidence"
  | "classified"
  | "classifiedNoConfidence"
  | "absent"
  | "absentNoNote"
  | "failed"
  | "failedNoNote";

/**
 * The Configuration row for the intent step: a message key, the confidence to
 * translate (null when the trace has none; never invented), and plain values.
 */
export function intentTraceSummary(intent: RunIntentTrace): {
  key: IntentTraceKey;
  confidence: IntentConfidence | null;
  values: Record<string, string>;
} {
  const confidence = intent.confidence ?? null;
  if (intent.status === "used") {
    const suffix = confidence ? "" : "NoConfidence";
    if (intent.cached) return { key: `cached${suffix}`, confidence, values: {} };
    return {
      key: `classified${suffix}`,
      confidence,
      values: { tokens: formatTokenPair(intent.tokens_in, intent.tokens_out), cost: formatCost(intent.cost_usd) },
    };
  }
  const base = intent.status === "failed" ? "failed" : "absent";
  return intent.note
    ? { key: base, confidence: null, values: { note: intent.note } }
    : { key: `${base}NoNote`, confidence: null, values: {} };
}

/** One "Specs read" row: a legacy string has no tokens and no status. */
export interface SpecReadRow {
  path: string;
  tokens: number | null;
  status: SpecReadStatus | null;
}

/** Normalise `specs_read` (objects since M5, plain path strings before) into display rows. */
export function specReadRows(specs: RunTrace["specs_read"]): SpecReadRow[] {
  return specs.map((sp) =>
    typeof sp === "string" ? { path: sp, tokens: null, status: null } : { path: sp.path, tokens: sp.tokens, status: sp.status },
  );
}

/** First 7 characters of a commit hash. */
export function shortCommit(sha: string): string {
  return sha.slice(0, 7);
}
