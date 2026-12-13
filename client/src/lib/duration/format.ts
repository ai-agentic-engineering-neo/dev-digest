import prettyMs from "pretty-ms";

/** Placeholder for a run that has no duration yet (running, failed early). */
export const NO_DURATION = "—";

/**
 * Human-readable duration of an agent run, e.g. "8.2s" or "1m 3s".
 * `durationMs` comes from `RunSummary.duration_ms`.
 */
export function formatRunDuration(durationMs: number | null | undefined): string {
  if (durationMs == null) return NO_DURATION;
  return prettyMs(durationMs * 1000, { secondsDecimalDigits: 1 });
}

/** Total duration of several runs, in the same format. */
export function formatTotalDuration(durations: (number | null)[]): string {
  const total = durations.reduce<number>((sum, d) => sum + (d ?? 0), 0);
  return formatRunDuration(total / durations.length);
}
