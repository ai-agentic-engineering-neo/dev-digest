import type { Severity } from "@devdigest/shared";

/** Open CRITICAL findings. Fallback when the run row (with its server-side `blockers`) is unknown. */
export function countBlockers(
  findings: { severity: Severity; dismissed_at: string | null }[],
): number {
  return findings.filter((f) => f.severity === "CRITICAL" && !f.dismissed_at).length;
}
