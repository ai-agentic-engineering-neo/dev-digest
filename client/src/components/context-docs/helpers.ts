import type { ContextDocument, ContextListing } from "@devdigest/shared";
import { BLOCK_HEADING } from "./constants";

/** Documents whose path or title contains `query`, ignoring case. An empty query keeps all. */
export function filterDocs(
  docs: readonly ContextDocument[],
  query: string,
): ContextDocument[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...docs];
  return docs.filter(
    (d) =>
      d.path.toLowerCase().includes(q) || d.title.toLowerCase().includes(q),
  );
}

/** Last segment of a repository path. */
export function fileName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** Directory part of a repository path; `/` for a file at the root. */
export function dirName(path: string): string {
  const i = path.lastIndexOf("/");
  return i <= 0 ? "/" : path.slice(0, i);
}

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
