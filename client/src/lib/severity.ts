/* severity.ts — how a finding severity looks and ranks, shared by the finding
   card and the multi-agent results page. */

/** Severity → CSS colour token. */
export const SEV_COLOR: Record<string, string> = {
  CRITICAL: "var(--crit)",
  WARNING: "var(--warn)",
  SUGGESTION: "var(--sugg)",
  INFO: "var(--info)",
};

/** Fallback colour for an unknown severity. */
export const SEV_COLOR_FALLBACK = "var(--text-muted)";

const SEVERITY_ORDER = ["CRITICAL", "WARNING", "SUGGESTION"];

/** Sort key: 0 for the most severe; an unknown severity ranks last. */
export function severityRank(severity: string): number {
  const i = SEVERITY_ORDER.indexOf(severity);
  return i === -1 ? SEVERITY_ORDER.length : i;
}
