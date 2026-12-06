import type { ContextDocument } from "@devdigest/shared";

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
