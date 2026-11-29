import type { LogLine } from "@devdigest/ui";
import type { RunIntentTrace, RunTrace } from "@devdigest/shared";
import { formatCost, formatTokenPair } from "../../../helpers";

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

/** The Configuration row for the intent step: a message key (under `trace.intent`) and its values. */
export function intentTraceSummary(intent: RunIntentTrace): { key: string; values: Record<string, string> } {
  const confidence = intent.confidence ?? "weak";
  if (intent.status === "used") {
    if (intent.cached) return { key: "cached", values: { confidence } };
    return {
      key: "classified",
      values: { confidence, tokens: formatTokenPair(intent.tokens_in, intent.tokens_out), cost: formatCost(intent.cost_usd) },
    };
  }
  const base = intent.status === "failed" ? "failed" : "absent";
  return intent.note ? { key: base, values: { note: intent.note } } : { key: `${base}NoNote`, values: {} };
}
