import type { FindingRecord, PrFile, ReviewRecord, SmartDiff, SmartDiffRole } from "@devdigest/shared";

/**
 * Findings of the latest review of each agent (`reviews` is newest-first;
 * reviews without an agent are skipped). Same rule as the server's smart diff.
 */
export function latestFindings(reviews: ReviewRecord[]): FindingRecord[] {
  const seen = new Set<string>();
  const out: FindingRecord[] = [];
  for (const r of reviews) {
    if (!r.agent_id || seen.has(r.agent_id)) continue;
    seen.add(r.agent_id);
    out.push(...r.findings);
  }
  return out;
}

export interface FileGroup {
  role: SmartDiffRole;
  files: PrFile[];
}

/** PR files in smart-diff group order; a file the response does not list goes to `core`. */
export function groupFiles(files: PrFile[], smartDiff: SmartDiff): FileGroup[] {
  const byPath = new Map(files.map((f) => [f.path, f]));
  const listed = new Set(smartDiff.groups.flatMap((g) => g.files.map((f) => f.path)));
  return smartDiff.groups.map((g) => ({
    role: g.role,
    files: [
      ...g.files.flatMap((f) => byPath.get(f.path) ?? []),
      ...(g.role === "core" ? files.filter((f) => !listed.has(f.path)) : []),
    ],
  }));
}

/** How many of these files have a finding that is not dismissed. */
export function countFilesWithFindings(files: PrFile[], findings: FindingRecord[]): number {
  return files.filter((file) => findings.some((f) => f.file === file.path && !f.dismissed_at)).length;
}
