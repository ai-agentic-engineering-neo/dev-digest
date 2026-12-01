import type { LogLine } from "@devdigest/ui";
import type { RunEvent, RunTrace } from "@devdigest/shared";

/** Map run-bus events to the LiveLogStream LogLine shape. */
export function eventsToLog(events: Pick<RunEvent, "t" | "kind" | "msg">[]): LogLine[] {
  return events.map((e) => ({ t: e.t, k: e.kind as LogLine["k"], m: e.msg }));
}

/** Map a persisted trace's log to the LiveLogStream LogLine shape. */
export function traceLog(trace: RunTrace | undefined): LogLine[] {
  return trace?.log.map((l) => ({ t: l.t, k: l.kind as LogLine["k"], m: l.msg })) ?? [];
}
