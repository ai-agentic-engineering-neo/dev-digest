import type { LogLine } from "@devdigest/ui";
import type { RunTrace } from "@devdigest/shared";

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

export interface SpecRead {
  path: string;
  /** `attached`: injected Project Context document; `intent`: read by the intent layer. */
  source: "attached" | "intent";
}

/**
 * "Specs read" rows: every injected (or truncated) attached document and every
 * spec the intent layer read, each path once. Traces stored before Project
 * Context have no `project_context` and yield intent rows only.
 */
export function specsReadWithSource(trace: RunTrace): SpecRead[] {
  const attached = new Set(
    (trace.project_context?.docs ?? [])
      .filter((d) => d.status === "injected" || d.status === "truncated")
      .map((d) => d.path),
  );
  const seen = new Set<string>();
  const rows: SpecRead[] = [];
  for (const path of [...trace.specs_read, ...attached]) {
    if (seen.has(path)) continue;
    seen.add(path);
    rows.push({ path, source: attached.has(path) ? "attached" : "intent" });
  }
  return rows;
}

/** Seconds-formatted duration. */
export function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

/** Token in→out summary — lives in the pulls helpers now (shared with RunCostBadge). */
export { formatTokens } from "@/lib/format";
