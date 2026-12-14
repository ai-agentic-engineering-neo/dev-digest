import type { FindingRecord, Severity } from "@devdigest/shared";
import { sortBySeverity } from "@/lib/severity";
import { LOW_CONFIDENCE_THRESHOLD } from "./constants";

/**
 * The findings the panel lists: optionally only one severity, optionally
 * without low-confidence ones (the two filters combine), sorted by severity.
 */
export function visibleFindings(
  findings: FindingRecord[],
  hideLow: boolean,
  severity: Severity | null = null,
): FindingRecord[] {
  let shown = findings;
  if (severity) shown = shown.filter((finding) => finding.severity === severity);
  if (hideLow) shown = shown.filter((f) => f.confidence >= LOW_CONFIDENCE_THRESHOLD);
  return sortBySeverity(shown);
}
