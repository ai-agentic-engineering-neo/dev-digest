import type { FindingRecord, PrFile, ReviewRecord, SmartDiff, SmartDiffRole } from "@devdigest/shared";
import { hasOpenFinding } from "@/components/diff-viewer";
import { COLLAPSED_ROLES } from "./constants";

/**
 * The latest reviews (`reviews` is newest-first): only `kind: "review"`, one
 * newest per agent; reviews without an agent form one group of their own. Same
 * rule as the server's `pickLatestReviews`; both are tested against
 * `server/test/fixtures/latest-review-cases.ts`.
 */
export function latestReviews(reviews: ReviewRecord[]): ReviewRecord[] {
  const seen = new Set<string | null>();
  return reviews.filter((r) => {
    if (r.kind !== "review" || seen.has(r.agent_id)) return false;
    seen.add(r.agent_id);
    return true;
  });
}

/** Findings of the latest reviews, see `latestReviews`. */
export function latestFindings(reviews: ReviewRecord[]): FindingRecord[] {
  return latestReviews(reviews).flatMap((r) => r.findings);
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
  return files.filter((file) => hasOpenFinding(file.path, findings)).length;
}

/** Whether a group is open before anyone has toggled it. */
export function groupOpensByDefault(
  role: SmartDiffRole,
  files: PrFile[],
  findings: FindingRecord[],
): boolean {
  return !COLLAPSED_ROLES.includes(role) || countFilesWithFindings(files, findings) > 0;
}

/** The role of the group that lists the path; null without a grouping or when no group lists it. */
export function roleOfPath(smartDiff: SmartDiff | undefined, path: string): SmartDiffRole | null {
  return smartDiff?.groups.find((g) => g.files.some((f) => f.path === path))?.role ?? null;
}
