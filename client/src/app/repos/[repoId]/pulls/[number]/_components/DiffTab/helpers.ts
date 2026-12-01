import type { FindingRecord, PrFile, ReviewRecord, SmartDiffResponse, SmartDiffRole } from "@devdigest/shared";
import { ROLE_ORDER } from "./constants";

/**
 * Rule L (server spec D4): the latest `kind = "review"` review of each agent (a review
 * without an agent counts on its own), and all of their findings, dismissed included
 * (cards show those muted; dots and counters filter them out).
 */
export function selectDiffFindings(reviews: ReadonlyArray<ReviewRecord>): FindingRecord[] {
  const newestFirst = reviews
    .filter((r) => r.kind === "review")
    // Same tie-break as the server (smart-diff domain): equal timestamps → higher id first.
    .sort(
      (a, b) =>
        Date.parse(b.created_at) - Date.parse(a.created_at) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0),
    );
  const seen = new Set<string>();
  const out: FindingRecord[] = [];
  for (const r of newestFirst) {
    const agentKey = r.agent_id ?? `review:${r.id}`;
    if (seen.has(agentKey)) continue;
    seen.add(agentKey);
    out.push(...r.findings);
  }
  return out;
}

/**
 * Files grouped by Smart Diff role: groups in ROLE_ORDER, files in `pr.files` order
 * inside a group, empty groups dropped. Null when there is no smart diff or it does
 * not cover every file (the caller falls back to Original order, D7).
 */
export function orderBySmartDiff(
  files: ReadonlyArray<PrFile>,
  smart: SmartDiffResponse | undefined,
): { role: SmartDiffRole; files: PrFile[] }[] | null {
  if (!smart) return null;
  const roleByPath = new Map<string, SmartDiffRole>();
  for (const g of smart.groups) for (const f of g.files) roleByPath.set(f.path, g.role);
  if (!files.every((f) => roleByPath.has(f.path))) return null;
  return ROLE_ORDER.flatMap((role) => {
    const inRole = files.filter((f) => roleByPath.get(f.path) === role);
    return inRole.length > 0 ? [{ role, files: inRole }] : [];
  });
}

/** K on a group header: how many of the files have findings (files, not findings). */
export function filesWithFindings(files: ReadonlyArray<Pick<PrFile, "path">>, paths: ReadonlySet<string>): number {
  return files.filter((f) => paths.has(f.path)).length;
}

/** Added and deleted line totals over the files. */
export function diffTotals(files: ReadonlyArray<Pick<PrFile, "additions" | "deletions">>): {
  additions: number;
  deletions: number;
} {
  return files.reduce(
    (acc, f) => ({ additions: acc.additions + f.additions, deletions: acc.deletions + f.deletions }),
    { additions: 0, deletions: 0 },
  );
}
