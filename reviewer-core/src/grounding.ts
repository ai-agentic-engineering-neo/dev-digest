import type { Finding, UnifiedDiff } from '@devdigest/shared';

/**
 * Citation grounding — the mandatory mechanical gate for diff-findings.
 *
 * A diff-finding is kept ONLY if its [start_line, end_line] range intersects a
 * real hunk in the unified diff for the same file. Findings that fail are
 * dropped (the model "hallucinated" a location).
 *
 * EXCEPTION: findings from trusted full-file scanners (hooks / blast /
 * onboarding) are not tied to a diff hunk — they only require the file to be
 * present. The caller opts in via `fullFileKinds` (e.g. TRUSTED_FULL_FILE_KINDS).
 * The default is none, because `kind` in LLM output is model-controlled: honouring
 * it would let injected diff text skip the line check with `kind: "hook"`.
 */

/** Kinds that trusted, non-LLM scanners may ground against the file alone. */
export const TRUSTED_FULL_FILE_KINDS: ReadonlySet<string> = new Set([
  'secret_leak',
  'lethal_trifecta',
  'phantom',
  'hook',
]);

/** A citation wider than this is not a location; drop it instead of scanning it. */
export const MAX_FINDING_SPAN = 500;

export interface GroundingOptions {
  /** Kinds exempt from the line check. Pass only for findings from trusted scanners. */
  fullFileKinds?: ReadonlySet<string>;
}

export interface GroundingResult {
  kept: Finding[];
  dropped: { finding: Finding; reason: string }[];
}

/** Build a quick lookup of file → set of new-side line numbers covered by hunks. */
export function buildLineIndex(diff: UnifiedDiff): Map<string, Set<number>> {
  const idx = new Map<string, Set<number>>();
  for (const f of diff.files) {
    const set = new Set<number>();
    for (const h of f.hunks) {
      if (h.newLineNumbers && h.newLineNumbers.length > 0) {
        for (const n of h.newLineNumbers) set.add(n);
      } else {
        // fall back to the hunk's declared new range
        for (let n = h.newStart; n < h.newStart + Math.max(h.newLines, 1); n++) set.add(n);
      }
    }
    idx.set(f.path, set);
  }
  return idx;
}

function rangeIntersects(lines: Set<number>, start: number, end: number): boolean {
  const lo = Math.min(start, end);
  const hi = Math.max(start, end);
  // Walk the hunk lines, not the cited range: the range is model-controlled and
  // can be arbitrarily large.
  for (const n of lines) if (n >= lo && n <= hi) return true;
  return false;
}

/**
 * Apply the grounding gate to a set of findings against a unified diff.
 * Returns the kept findings and the dropped ones with reasons (for the trace).
 */
export function groundFindings(
  findings: Finding[],
  diff: UnifiedDiff,
  opts: GroundingOptions = {},
): GroundingResult {
  const fullFileKinds = opts.fullFileKinds ?? new Set<string>();
  const lineIndex = buildLineIndex(diff);
  const filesInDiff = new Set(diff.files.map((f) => f.path));
  const kept: Finding[] = [];
  const dropped: { finding: Finding; reason: string }[] = [];

  for (const finding of findings) {
    const isFullFile = finding.kind ? fullFileKinds.has(finding.kind) : false;

    if (!filesInDiff.has(finding.file)) {
      dropped.push({ finding, reason: `file '${finding.file}' not present in diff` });
      continue;
    }

    if (isFullFile) {
      // full-file scanners only need the file to be in the diff
      kept.push(finding);
      continue;
    }

    const lo = Math.min(finding.start_line, finding.end_line);
    const hi = Math.max(finding.start_line, finding.end_line);
    if (lo < 1 || hi - lo + 1 > MAX_FINDING_SPAN) {
      dropped.push({
        finding,
        reason: `lines ${finding.start_line}-${finding.end_line} are not a valid citation (must start at 1 or later and span at most ${MAX_FINDING_SPAN} lines)`,
      });
      continue;
    }

    const lines = lineIndex.get(finding.file) ?? new Set<number>();
    if (rangeIntersects(lines, finding.start_line, finding.end_line)) {
      kept.push(finding);
    } else {
      dropped.push({
        finding,
        reason: `lines ${finding.start_line}-${finding.end_line} do not intersect any diff hunk in '${finding.file}'`,
      });
    }
  }

  return { kept, dropped };
}

/** Human-readable summary, e.g. "3/3 passed" used in run-trace stats. */
export function groundingSummary(result: GroundingResult): string {
  const total = result.kept.length + result.dropped.length;
  return `${result.kept.length}/${total} passed`;
}
