import type { CiRunStatus } from "@devdigest/shared";

export const UNKNOWN = "—";
export const GITHUB_PREFIX = "https://github.com/";

export function formatCost(usd: number | null | undefined): string {
  return usd == null ? UNKNOWN : `$${usd.toFixed(4)}`;
}

/** Seconds → "42s" / "2m 5s". */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null) return UNKNOWN;
  const s = Math.round(seconds);
  if (s < 60) return `${s}s`;
  return `${Math.floor(s / 60)}m ${s % 60}s`;
}

/** Only GitHub URLs are rendered as links (the value comes from ingested data). */
export function safeJobUrl(url: string | null | undefined): string | null {
  return url && url.startsWith(GITHUB_PREFIX) ? url : null;
}

/** Narrow a persisted status string to the known enum, else null. */
export function asStatus(value: string | null | undefined): CiRunStatus | null {
  return value === "succeeded" || value === "failed" || value === "no_findings" || value === "running" ? value : null;
}

export const STATUS_COLOR: Record<CiRunStatus, string> = {
  succeeded: "var(--ok)",
  no_findings: "var(--ok)",
  failed: "var(--danger, #e5484d)",
  running: "var(--accent)",
};

export const STATUS_OPTIONS: CiRunStatus[] = ["succeeded", "no_findings", "failed", "running"];
