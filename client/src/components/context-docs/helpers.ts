import type { ContextListing } from "@devdigest/shared";
import { BLOCK_HEADING, PROJECT_CONTEXT_MAX_TOKENS } from "./constants";

/** Detach `path` when attached, else append it. */
export function togglePath(paths: readonly string[], path: string): string[] {
  return paths.includes(path)
    ? paths.filter((p) => p !== path)
    : [...paths, path];
}

/** Attached paths that the current listing no longer contains. */
export function missingPaths(
  attached: readonly string[],
  listing: Pick<ContextListing, "documents">,
): string[] {
  const known = new Set(listing.documents.map((d) => d.path));
  return attached.filter((p) => !known.has(p));
}

/** Estimated tokens of the union of attached and inherited paths (a duplicate counts once; unknown paths 0). */
export function effectiveTokenTotal(
  attached: readonly string[],
  inherited: readonly string[],
  listing: Pick<ContextListing, "documents">,
): number {
  const tokens = new Map(listing.documents.map((d) => [d.path, d.tokens]));
  let total = 0;
  for (const p of new Set([...attached, ...inherited]))
    total += tokens.get(p) ?? 0;
  return total;
}

/** The block as the run serializes it: the heading and one `- path` line per document. */
export function serializeAs(paths: readonly string[]): string {
  return [BLOCK_HEADING, ...paths.map((p) => `- ${p}`)].join("\n");
}

/** True when an estimated total would not fit in one run's project-context budget. */
export function isOverBudget(total: number): boolean {
  return total > PROJECT_CONTEXT_MAX_TOKENS;
}
