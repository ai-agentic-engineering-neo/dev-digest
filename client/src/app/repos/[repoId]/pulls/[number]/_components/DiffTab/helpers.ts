import type { FindingRecord, PrFile, ReviewRecord, SmartDiff, SmartDiffRole } from "@devdigest/shared";

/**
 * Findings of the latest reviews (`reviews` is newest-first): only
 * `kind: "review"`, one newest per agent; reviews without an agent form one
 * group of their own. Same rule as the server's `pickLatestReviews`; both are
 * tested against `server/test/fixtures/latest-review-cases.ts`.
 */
export function latestFindings(reviews: ReviewRecord[]): FindingRecord[] {
  const seen = new Set<string | null>();
  const out: FindingRecord[] = [];
  for (const r of reviews) {
    if (r.kind !== "review" || seen.has(r.agent_id)) continue;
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
