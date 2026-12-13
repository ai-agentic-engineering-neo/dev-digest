import type { EvalDashboardRow } from "@devdigest/shared";
import { SKIP_REASON_FALLBACK, SKIP_REASON_KEY } from "./constants";

/** A run's start as `YYYY-MM-DD` (UTC). */
export function runDate(iso: string): string {
  return iso.slice(0, 10);
}

/** An agent row's last run: `vN · date · x/y pass` as a key and values, or "never run". */
export function lastRunLine(
  row: Pick<EvalDashboardRow, "latest">,
): { key: "never" } | { key: "last"; values: { version: number; date: string; passed: number; scored: number } } {
  const run = row.latest;
  if (!run) return { key: "never" };
  return {
    key: "last",
    values: {
      version: run.agent_version,
      date: runDate(run.started_at),
      passed: run.metrics?.cases_passed ?? 0,
      scored: run.metrics?.cases_scored ?? 0,
    },
  };
}

/** Message key of a skip reason. */
export function skipReasonKey(reason: string): string {
  return (SKIP_REASON_KEY as Record<string, string>)[reason] ?? SKIP_REASON_FALLBACK;
}

/** A polled run: its detail once read, or the error when reading it failed. */
export interface PolledRun {
  data?: { status: string };
  isError: boolean;
}

/** Every started run has ended: read and not running, or its poll failed (it will not be read again). */
export function allRunsEnded(polls: readonly PolledRun[]): boolean {
  return polls.every((p) => p.isError || (p.data !== undefined && p.data.status !== "running"));
}

/** At least one started run could not be read. */
export function anyPollFailed(polls: readonly PolledRun[]): boolean {
  return polls.some((p) => p.isError);
}
