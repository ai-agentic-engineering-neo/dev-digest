/* Review findings inside the DiffViewer: pure helpers + the API shape the
   viewer needs. The card itself is supplied by the caller (render slot). */
import type { ReactNode } from "react";
import type { FindingRecord, Severity } from "@devdigest/shared";
import { keysForLine } from "./comments";
import type { Line } from "./helpers";
import { SEVERITY_ORDER } from "./constants";

export interface DiffFindingsApi {
  items: FindingRecord[];
  /** When false, finding cards are hidden (line markers and dots stay). */
  showCards: boolean;
  renderCard: (finding: FindingRecord) => ReactNode;
}

/** Whether the file at `path` has a finding that is not dismissed. */
export function hasOpenFinding(path: string, items: readonly FindingRecord[]): boolean {
  return items.some((f) => f.file === path && !f.dismissed_at);
}

/** Findings anchored to this line: `RIGHT:start_line`. */
export function findingsForLine(ln: Line, items: FindingRecord[]): FindingRecord[] {
  if (items.length === 0) return [];
  const keys = keysForLine(ln);
  return items.filter((f) => keys.includes(`RIGHT:${f.start_line}`));
}

/** Findings whose line is not in the patch (or there is no patch). */
export function findingsOutsidePatch(lines: Line[], items: FindingRecord[]): FindingRecord[] {
  const rendered = new Set(lines.flatMap(keysForLine));
  return items.filter((f) => !rendered.has(`RIGHT:${f.start_line}`));
}

/** The most severe of the findings that are not dismissed, or null. */
export function topSeverity(items: FindingRecord[]): Severity | null {
  return SEVERITY_ORDER.find((s) => items.some((f) => !f.dismissed_at && f.severity === s)) ?? null;
}
