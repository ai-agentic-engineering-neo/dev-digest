import type { LogLine } from "@devdigest/ui";
import type { RunIntentCall, RunTrace } from "@devdigest/shared";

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

/** What the trace shows next to the Skills prompt block (M2). */
export interface SkillsMeta {
  count: number;
  /** Token count formatted with thousands separators, or null when unknown. */
  tokens: string | null;
  /** Skill names in prompt order, comma-separated. */
  names: string;
}

/** Skills block summary from the trace's prompt assembly; null when no skills. */
export function skillsMeta(
  names: string[] | null | undefined,
  tokens: number | null | undefined,
): SkillsMeta | null {
  if (!names || names.length === 0) return null;
  return {
    count: names.length,
    tokens: tokens == null ? null : tokens.toLocaleString("en-US"),
    names: names.join(", "),
  };
}

/** Intent block meta for the trace's prompt assembly; null when the trace has no intent call. */
export function intentMeta(
  call: RunIntentCall | null | undefined,
): { confidence: string; model: string; status: string } | null {
  if (!call) return null;
  return { confidence: call.confidence ?? "—", model: call.model ?? "—", status: call.status };
}
