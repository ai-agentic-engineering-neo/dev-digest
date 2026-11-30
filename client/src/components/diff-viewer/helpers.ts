/** Pure helpers for the DiffViewer. */
import type { FindingRecord, Severity } from "@devdigest/shared";
import { HUNK_HEADER_RE, SEVERITY_RANK } from "./constants";

export interface Line {
  kind: "add" | "del" | "ctx" | "hunk";
  text: string;
  oldNo?: number;
  newNo?: number;
}

/** Parse unified-diff patch text into renderable lines with old/new line numbers. */
export function parsePatch(patch: string | null | undefined): Line[] {
  if (!patch) return [];
  const out: Line[] = [];
  let oldNo = 0;
  let newNo = 0;
  for (const raw of patch.split("\n")) {
    if (raw.startsWith("@@")) {
      const m = raw.match(HUNK_HEADER_RE);
      if (m) {
        oldNo = parseInt(m[1]!, 10);
        newNo = parseInt(m[2]!, 10);
      }
      out.push({ kind: "hunk", text: raw });
    } else if (raw.startsWith("+")) {
      out.push({ kind: "add", text: raw.slice(1), newNo });
      newNo++;
    } else if (raw.startsWith("-")) {
      out.push({ kind: "del", text: raw.slice(1), oldNo });
      oldNo++;
    } else {
      out.push({ kind: "ctx", text: raw.slice(raw.startsWith(" ") ? 1 : 0), oldNo, newNo });
      oldNo++;
      newNo++;
    }
  }
  return out;
}

/** Findings located in the given file. */
export function findingsForPath(findings: FindingRecord[], path: string): FindingRecord[] {
  return findings.filter((f) => f.file === path);
}

/** Highest severity among the non-dismissed findings, or null when there are none. */
export function highestSeverity(findings: FindingRecord[]): Severity | null {
  let best: Severity | null = null;
  for (const f of findings) {
    if (f.dismissed_at) continue;
    if (best === null || SEVERITY_RANK[f.severity] > SEVERITY_RANK[best]) best = f.severity;
  }
  return best;
}

const bySeverityDesc = (a: FindingRecord, b: FindingRecord) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];

/**
 * Split a file's findings into those anchored to a rendered RIGHT line
 * (keyed `RIGHT:${start_line}`) and the rest ("off patch"). Each list is
 * ordered by severity, highest first (stable).
 */
export function partitionFindings(
  fileFindings: FindingRecord[],
  renderedRightKeys: Set<string>,
): { matched: Map<string, FindingRecord[]>; offPatch: FindingRecord[] } {
  const matched = new Map<string, FindingRecord[]>();
  const offPatch: FindingRecord[] = [];
  for (const f of fileFindings) {
    // Same key shape as comments.ts `lineKey("RIGHT", n)`; inlined because comments.ts imports types from this file (import cycle).
    const key = `RIGHT:${f.start_line}`;
    if (renderedRightKeys.has(key)) {
      const list = matched.get(key) ?? [];
      list.push(f);
      matched.set(key, list);
    } else {
      offPatch.push(f);
    }
  }
  for (const list of matched.values()) list.sort(bySeverityDesc);
  offPatch.sort(bySeverityDesc);
  return { matched, offPatch };
}
