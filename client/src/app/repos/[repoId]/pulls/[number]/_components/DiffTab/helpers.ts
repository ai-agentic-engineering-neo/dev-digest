import type { FindingRecord, PrFile, ReviewRecord, Severity, SmartDiff, SmartDiffRole } from "@devdigest/shared";
import type { DiffFocus } from "@/components/diff-viewer";
import type { DiffOrder } from "../DiffOrderToggle";
import { DEFAULT_OPEN_ROLES, FALLBACK_ROLE } from "./constants";

/** Keep the findings whose file is one of the PR's files, in their order. */
export function findingsInFiles(findings: FindingRecord[], files: PrFile[]): FindingRecord[] {
  const paths = new Set(files.map((f) => f.path));
  return findings.filter((f) => paths.has(f.file));
}

/**
 * Bucket the PR's files by role. Group order comes from the response, files
 * keep the PR detail's (GitHub) order, a file the response does not list goes
 * to the fallback role, a group without files stays (empty), and a role with
 * no group gets one at the end so no file is dropped.
 */
export function bucketByRole(
  files: PrFile[],
  smartDiff: SmartDiff,
): { role: SmartDiffRole; files: PrFile[] }[] {
  const roleOf = new Map<string, SmartDiffRole>();
  for (const g of smartDiff.groups) for (const f of g.files) roleOf.set(f.path, g.role);
  const buckets = smartDiff.groups.map((g) => ({ role: g.role, files: [] as PrFile[] }));
  for (const file of files) {
    const role = roleOf.get(file.path) ?? FALLBACK_ROLE;
    let bucket = buckets.find((b) => b.role === role);
    if (!bucket) {
      bucket = { role, files: [] };
      buckets.push(bucket);
    }
    bucket.files.push(file);
  }
  return buckets;
}

/** How many of the files have at least one finding. */
export function filesWithFindingsCount(files: PrFile[], findings: FindingRecord[]): number {
  const withFinding = new Set(findings.map((f) => f.file));
  return files.filter((f) => withFinding.has(f.path)).length;
}

/** Severity of the first finding in these files (input is most severe first), or null. */
export function firstSeverityIn(files: PrFile[], findings: FindingRecord[]): Severity | null {
  const paths = new Set(files.map((f) => f.path));
  return findings.find((f) => paths.has(f.file))?.severity ?? null;
}

/** A group opens by default for the core roles, or when it holds a finding. */
export function isGroupOpenByDefault(role: SmartDiffRole, hasFinding: boolean): boolean {
  return DEFAULT_OPEN_ROLES.includes(role) || hasFinding;
}

/**
 * Message key (under `prReview.smartDiff`) and values of the one visibility
 * button for GitHub comments and findings; null when there is nothing to hide.
 */
export function visibilityToggle(
  commentCount: number,
  findingCount: number,
  shown: boolean,
): { key: string; values: Record<string, number> } | null {
  if (commentCount === 0 && findingCount === 0) return null;
  const verb = shown ? "hide" : "show";
  if (commentCount > 0 && findingCount > 0) {
    return { key: `visibility.${verb}Both`, values: { comments: commentCount, findings: findingCount } };
  }
  if (commentCount > 0) return { key: `visibility.${verb}Comments`, values: { count: commentCount } };
  return { key: `visibility.${verb}Findings`, values: { count: findingCount } };
}

/** Comments and findings are shown when the user chose so, else when the PR has findings. */
export function defaultShown(userChoice: boolean | null, findingCount: number): boolean {
  return userChoice ?? findingCount > 0;
}

/** Whether any review of kind `review` exists (a summary does not count). */
export function hasAnyReview(reviews: Pick<ReviewRecord, "kind">[]): boolean {
  return reviews.some((rv) => rv.kind === "review");
}

/**
 * What the body of the tab shows: a placeholder while the roles load in smart
 * order, the flat GitHub-order list in original order or without roles (failed
 * or absent), else the groups.
 */
export function diffBodyMode(
  order: DiffOrder,
  state: { loading: boolean; error: boolean; hasRoles: boolean },
): "placeholder" | "flat" | "grouped" {
  if (state.loading && order === "smart") return "placeholder";
  if (order === "original" || state.error || !state.hasRoles) return "flat";
  return "grouped";
}

/** Whether the deep-linked file is one of the group's files. */
export function groupHoldsFocus(groupFiles: PrFile[], focus: DiffFocus | null | undefined): boolean {
  return !!focus && groupFiles.some((f) => f.path === focus.path);
}
