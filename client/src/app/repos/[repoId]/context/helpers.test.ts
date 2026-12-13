import { describe, it, expect } from "vitest";
import type { ContextDocument } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { filterDocs } from "@/lib/context-docs";
import {
  allFolderPaths,
  buildDocTree,
  firstFile,
  folderPathsOf,
  isNotFound,
  selectedDoc,
  type TreeNode,
} from "./helpers";

function doc(path: string, title = path): ContextDocument {
  return { path, type: "doc", title, size_bytes: 10, tokens: 3, used_by: [], used_by_count: 0 };
}

const DOCS = [doc("specs/x/b.md"), doc("docs/a.md"), doc("README-notes.md")];

function shape(nodes: readonly TreeNode[]): unknown[] {
  return nodes.map((n) => (n.kind === "folder" ? [n.path, shape(n.children)] : n.doc.path));
}

describe("buildDocTree", () => {
  it("puts folders first, then files, each level sorted by name", () => {
    expect(shape(buildDocTree(DOCS))).toEqual([
      ["docs", ["docs/a.md"]],
      ["specs", [["specs/x", ["specs/x/b.md"]]]],
      "README-notes.md",
    ]);
  });

  it("sorts by plain code-unit comparison within a level", () => {
    const tree = buildDocTree([doc("b.md"), doc("B.md"), doc("a.md"), doc("z/q.md"), doc("A/q.md")]);
    expect(shape(tree)).toEqual([["A", ["A/q.md"]], ["z", ["z/q.md"]], "B.md", "a.md", "b.md"]);
  });

  it("keeps the same file name in two folders apart", () => {
    const tree = buildDocTree([doc("docs/index.md"), doc("specs/index.md")]);
    expect(shape(tree)).toEqual([["docs", ["docs/index.md"]], ["specs", ["specs/index.md"]]]);
    const folder = tree[0];
    expect(folder?.kind === "folder" && folder.name).toBe("docs");
  });

  it("returns an empty tree for no documents", () => {
    expect(buildDocTree([])).toEqual([]);
  });

  it("keeps a filter match under its parent folder (rate)", () => {
    const docs = [doc("docs/rate-limiting.prd.md"), doc("docs/other.md"), doc("specs/z.md")];
    expect(shape(buildDocTree(filterDocs(docs, "rate")))).toEqual([
      ["docs", ["docs/rate-limiting.prd.md"]],
    ]);
  });
});

describe("firstFile", () => {
  it("returns the first file in display order, depth-first", () => {
    expect(firstFile(buildDocTree(DOCS))?.path).toBe("docs/a.md");
  });

  it("returns a root file when there are no folders", () => {
    expect(firstFile(buildDocTree([doc("b.md"), doc("a.md")]))?.path).toBe("a.md");
  });

  it("returns null for an empty tree", () => {
    expect(firstFile([])).toBeNull();
  });
});

describe("folderPathsOf", () => {
  it("lists every ancestor folder, outermost first", () => {
    expect(folderPathsOf("specs/x/b.md")).toEqual(["specs", "specs/x"]);
  });

  it("is empty for a root file", () => {
    expect(folderPathsOf("README.md")).toEqual([]);
  });
});

describe("allFolderPaths", () => {
  it("lists every folder path of the tree", () => {
    expect([...allFolderPaths(buildDocTree(DOCS))].sort()).toEqual(["docs", "specs", "specs/x"]);
  });

  it("is empty when the tree has only files", () => {
    expect(allFolderPaths(buildDocTree([doc("a.md")]))).toEqual([]);
  });
});

describe("selectedDoc", () => {
  it("opens the listed document named by the path param", () => {
    expect(selectedDoc(DOCS, "specs/x/b.md")).toEqual({ kind: "doc", doc: DOCS[0] });
  });

  it("defaults to the first file of the tree when there is no param", () => {
    expect(selectedDoc(DOCS, null)).toEqual({ kind: "doc", doc: DOCS[1] });
  });

  it("reports notFound for a path that is not listed", () => {
    expect(selectedDoc(DOCS, "gone.md")).toEqual({ kind: "notFound" });
  });

  it("reports none for an empty list without a param", () => {
    expect(selectedDoc([], null)).toEqual({ kind: "none" });
  });
});

describe("isNotFound", () => {
  it("is true for an ApiError with status 404", () => {
    expect(isNotFound(new ApiError("missing", 404))).toBe(true);
  });

  it("is false for other statuses and non-ApiError values", () => {
    expect(isNotFound(new ApiError("boom", 500))).toBe(false);
    expect(isNotFound(new Error("404"))).toBe(false);
    expect(isNotFound(null)).toBe(false);
  });
});
