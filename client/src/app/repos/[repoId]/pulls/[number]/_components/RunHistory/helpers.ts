import type { RunSummary, PrCommit } from "@devdigest/shared";

export type RunOutcomeKey = "running" | "error" | "cancelled" | "rejected" | "reviewed" | "approved";

/** Review outcome of a run: lifecycle states first, then blockers/findings for settled runs. */
export function runOutcomeKey(run: RunSummary): RunOutcomeKey {
  const status = run.status ?? "";
  if (status === "running") return "running";
  if (status === "failed") return "error";
  if (status === "cancelled") return "cancelled";
  // Settled ("done"): the deterministic outcome.
  if ((run.blockers ?? 0) > 0) return "rejected";
  if ((run.findings_count ?? 0) > 0) return "reviewed";
  return "approved";
}

export type TimelineItem =
  | { kind: "run"; ts: number; run: RunSummary }
  | { kind: "commit"; ts: number; commit: PrCommit };

/** Epoch ms for sorting; unparseable / missing timestamps sort last. */
export function timestampOf(s: string | null | undefined): number {
  if (!s) return 0;
  const n = Date.parse(s);
  return Number.isNaN(n) ? 0 : n;
}

/** Runs and commits interleaved, newest first (stable for equal timestamps). */
export function buildTimeline(runs: RunSummary[], commits: PrCommit[]): TimelineItem[] {
  return [
    ...runs.map((run) => ({ kind: "run" as const, ts: timestampOf(run.ran_at), run })),
    ...commits.map((commit) => ({
      kind: "commit" as const,
      ts: timestampOf(commit.committed_at),
      commit,
    })),
  ].sort((a, b) => b.ts - a.ts);
}
