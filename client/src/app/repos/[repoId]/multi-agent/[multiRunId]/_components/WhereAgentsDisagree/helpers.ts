import type { Conflict, ConflictTake } from "@devdigest/shared";
import { TAKE_LABEL_KEY } from "./constants";

/** The groups to show: every one, or only those where the agents disagree. */
export function visibleGroups(groups: Conflict[], onlyConflicts: boolean): Conflict[] {
  return onlyConflicts ? groups.filter((g) => g.conflict) : groups;
}

/** Which empty text applies, or null when there are groups to show. */
export function emptyStateKey(groups: Conflict[], onlyConflicts: boolean): "noGroups" | "allAgree" | null {
  if (groups.length === 0) return "noGroups";
  return visibleGroups(groups, onlyConflicts).length === 0 ? "allAgree" : null;
}

/** Message key (under `disagree`) of a take's label: its severity when flagged, else its kind. */
export function takeLabelKey(take: ConflictTake): string {
  return take.kind === "flagged" ? `severity.${take.severity ?? "SUGGESTION"}` : `take.${TAKE_LABEL_KEY[take.kind]}`;
}

/** The finding a flagged take opens: the one carrying the take's title, else its first. */
export function takeFindingId(take: ConflictTake): string | null {
  const f = take.findings.find((x) => x.title === take.title) ?? take.findings[0];
  return f?.id ?? null;
}

/** True when the take flagged something and every finding of it was dismissed. */
export function takeDismissed(take: ConflictTake): boolean {
  return take.findings.length > 0 && take.findings.every((f) => f.dismissed);
}
