import type { ContextDocument } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { filterDocs } from "@/lib/context-docs";

export type TreeNode =
  | { kind: "folder"; name: string; path: string; children: TreeNode[] }
  | { kind: "file"; name: string; doc: ContextDocument };

export type Selection =
  | { kind: "doc"; doc: ContextDocument }
  | { kind: "notFound" }
  | { kind: "none" };

function byName(a: TreeNode, b: TreeNode): number {
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
}

function sortLevel(nodes: TreeNode[]): void {
  nodes.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
    return byName(a, b);
  });
  for (const n of nodes) if (n.kind === "folder") sortLevel(n.children);
}

/** Documents as nested folders: folders before files, each level sorted by name (code units). */
export function buildDocTree(docs: readonly ContextDocument[]): TreeNode[] {
  const root: TreeNode[] = [];
  const folders = new Map<string, Extract<TreeNode, { kind: "folder" }>>();
  for (const doc of docs) {
    const parts = doc.path.split("/");
    const file = parts.pop() ?? doc.path;
    let level = root;
    for (const [i, name] of parts.entries()) {
      const path = parts.slice(0, i + 1).join("/");
      let folder = folders.get(path);
      if (!folder) {
        folder = { kind: "folder", name, path, children: [] };
        folders.set(path, folder);
        level.push(folder);
      }
      level = folder.children;
    }
    level.push({ kind: "file", name: file, doc });
  }
  sortLevel(root);
  return root;
}

/** First file in display order, depth-first. */
export function firstFile(nodes: readonly TreeNode[]): ContextDocument | null {
  for (const n of nodes) {
    if (n.kind === "file") return n.doc;
    const inner = firstFile(n.children);
    if (inner) return inner;
  }
  return null;
}

/** Ancestor folders of a document path, outermost first. */
export function folderPathsOf(path: string): string[] {
  const parts = path.split("/").slice(0, -1);
  return parts.map((_, i) => parts.slice(0, i + 1).join("/"));
}

/** Every folder path in the tree. */
export function allFolderPaths(nodes: readonly TreeNode[]): string[] {
  return nodes.flatMap((n) =>
    n.kind === "folder" ? [n.path, ...allFolderPaths(n.children)] : [],
  );
}

/** The tree of the documents matching `query` (path or title, ignoring case). */
export function filteredTree(
  docs: readonly ContextDocument[],
  query: string,
): TreeNode[] {
  return buildDocTree(filterDocs(docs, query));
}

/** The document `pathParam` names; the first file of the tree when absent; notFound when unlisted. */
export function selectedDoc(
  docs: readonly ContextDocument[],
  pathParam: string | null,
): Selection {
  if (pathParam !== null) {
    const doc = docs.find((d) => d.path === pathParam);
    return doc ? { kind: "doc", doc } : { kind: "notFound" };
  }
  const first = firstFile(buildDocTree(docs));
  return first ? { kind: "doc", doc: first } : { kind: "none" };
}

/** True for an API 404. */
export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}
