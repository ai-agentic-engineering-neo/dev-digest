import type { EvalDashboardRow } from "@devdigest/shared";
import { SKIP_REASON_FALLBACK, SKIP_REASON_KEY } from "./constants";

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
      date: run.started_at.slice(0, 10),
      passed: run.metrics?.cases_passed ?? 0,
      scored: run.metrics?.cases_scored ?? 0,
    },
  };
}

/** Message key of a skip reason. */
export function skipReasonKey(reason: string): string {
  return (SKIP_REASON_KEY as Record<string, string>)[reason] ?? SKIP_REASON_FALLBACK;
}

/** Every started run has been read and none is still running. */
export function allRunsEnded(runs: readonly ({ status: string } | undefined)[]): boolean {
  return runs.every((r) => r !== undefined && r.status !== "running");
}
