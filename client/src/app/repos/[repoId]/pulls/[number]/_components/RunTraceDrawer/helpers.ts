import type { LogLine } from "@devdigest/ui";
import type { RunTrace } from "@devdigest/shared";
import { formatTokenFlow } from "@/components/run-cost-badge";

interface RawEvent {
  t: string;
  kind: string;
  msg: string;
}

/** Map run-bus events to the LiveLogStream LogLine shape. */
export function eventsToLog(events: RawEvent[]): LogLine[] {
  return events.map((event) => ({ t: event.t, k: event.kind as LogLine["k"], m: event.msg }));
}

/** Map a persisted trace's log to the LiveLogStream LogLine shape. */
export function traceLog(trace: RunTrace | undefined): LogLine[] {
  return trace?.log.map((line) => ({ t: line.t, k: line.kind as LogLine["k"], m: line.msg })) ?? [];
}

/** Seconds-formatted duration. */
export function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

/** Token in→out summary (e.g. "12.0K→1.5K") — shared format with RunCostBadge. */
export function formatTokens(tokensIn: number, tokensOut: number): string {
  return formatTokenFlow(tokensIn, tokensOut)!;
}
