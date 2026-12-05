/* Agent findings inside the DiffViewer (Smart Diff, M4). Pure helpers + the API
   shape the viewer needs; the caller decides which findings count (Rule L) and
   passes them in. Findings anchor to the new side of the diff at `start_line`. */
import type { FindingActionKind, FindingRecord, Severity } from "@devdigest/shared";
import { SEVERITY_LEVELS } from "@/lib/severity";
import { lineKey } from "./comments";

/** What the viewer needs to show findings and act on them. */
export interface DiffFindingApi {
  /** Findings of the reviews that count (all of them, dismissed included: those render muted). */
  findings: FindingRecord[];
  /** Show the finding cards (inline and off-diff). Markers (dot, stripe, line label) stay either way. */
  showFindings: boolean;
  onAction:(f: FindingRecord, action: FindingActionKind) => void;
  isPending: (findingId: string) => boolean;
  repoFullName?: string | null;
  headSha?: string | null;
}

/** `RIGHT:${start_line}`: the rendered-line key a finding is matched on. */
export function findingKey(f: Pick<FindingRecord, "start_line">): string {
  return lineKey("RIGHT", f.start_line)!;
}

/**
 * Split a file's findings into those whose line is rendered in the diff (keyed)
 * and those that are not (shown at the top of the file), mirroring
 * `partitionThreads` so nothing is silently dropped.
 */
export function partitionFindings(
  fileFindings: FindingRecord[],
  renderedKeys: Set<string>,
): { matched: Map<string, FindingRecord[]>; unmapped: FindingRecord[] } {
  const matched = new Map<string, FindingRecord[]>();
  const unmapped: FindingRecord[] = [];
  for (const f of fileFindings) {
    const key = findingKey(f);
    if (renderedKeys.has(key)) {
      const list = matched.get(key) ?? [];
      list.push(f);
      matched.set(key, list);
    } else {
      unmapped.push(f);
    }
  }
  return { matched, unmapped };
}

/** Most severe level among the findings (CRITICAL → WARNING → SUGGESTION), or null when there are none. */
export function mostSevere(findings: ReadonlyArray<Pick<FindingRecord, "severity">>): Severity | null {
  for (const level of SEVERITY_LEVELS) {
    if (findings.some((f) => f.severity === level)) return level;
  }
  return null;
}

/** Non-dismissed findings: the ones that mark a file or a line (Rule L). */
export function openFindings<T extends Pick<FindingRecord, "dismissed_at">>(findings: ReadonlyArray<T>): T[] {
  return findings.filter((f) => !f.dismissed_at);
}

/** Paths with at least one non-dismissed finding (Rule L). */
export function pathsWithFindings(findings: ReadonlyArray<Pick<FindingRecord, "file" | "dismissed_at">>): Set<string> {
  return new Set(openFindings(findings).map((f) => f.file));
}
