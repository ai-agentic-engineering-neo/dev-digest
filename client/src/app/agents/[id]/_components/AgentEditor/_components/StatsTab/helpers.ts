/** Pure formatting for the Stats tab. */

/** 6200 → "6.2" (seconds, one decimal); null → "—". */
export function formatDurationSeconds(ms: number | null | undefined): string {
  return ms == null ? "—" : (ms / 1000).toFixed(1);
}

/** 15_400 → "15k", 1_250_000 → "1.3M", 950 → "950", null → "—". */
export function compactTokens(n: number | null | undefined): string {
  if (n == null) return "—";
  if (n >= 1_000_000) return `${Number((n / 1_000_000).toFixed(1))}M`;
  if (n >= 1000) return `${Math.round(n / 1000)}k`;
  return String(n);
}

/** Signed USD delta like "-$0.01"; null when unknown on either side or unchanged. */
export function costDelta(
  current: number | null,
  prev: number | null,
): { text: string; better: boolean } | null {
  if (current == null || prev == null) return null;
  const d = current - prev;
  if (Math.abs(d) < 0.005) return null;
  return { text: `${d < 0 ? "-" : "+"}$${Math.abs(d).toFixed(2)}`, better: d < 0 };
}

/** 0.784 → 78 (whole percent); null stays null. */
export function toPercent(rate: number | null | undefined): number | null {
  return rate == null ? null : Math.round(rate * 100);
}

/** Opens the run's trace drawer on its PR page; null when the PR is unknown. */
export function traceHref(run: { repo_id: string | null; pr_number: number | null; run_id: string }): string | null {
  if (!run.repo_id || run.pr_number == null) return null;
  return `/repos/${run.repo_id}/pulls/${run.pr_number}?tab=findings&trace=${run.run_id}`;
}

/** ISO timestamp → "2026-06-01 09:14" in local time. */
export function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "2026-11-30" (week start) → "Nov 30" for the bar labels. */
export function weekLabel(weekStart: string): string {
  const d = new Date(`${weekStart}T00:00:00Z`);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}
