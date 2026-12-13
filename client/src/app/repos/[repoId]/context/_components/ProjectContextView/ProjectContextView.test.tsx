import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import type { ContextDocument, ContextListing, Repo } from "@devdigest/shared";
import { ApiErrorReply, mockApi, renderWithProviders } from "@/test/render";

const replace = vi.fn();
let search = "";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams(search),
}));

import { ProjectContextView } from "./ProjectContextView";

const repo = { id: "r1", full_name: "acme/blog", default_branch: "main" } as Repo;
const doc = (path: string, title = path): ContextDocument => ({
  path,
  type: "doc",
  title,
  size_bytes: 1,
  tokens: 1,
  used_by: [],
  used_by_count: 0,
});
const listing = (over: Partial<ContextListing> = {}): ContextListing => ({
  documents: [doc("docs/a.md"), doc("docs/rate-limits.md"), doc("specs/x/b.md")],
  truncated: false,
  reason: null,
  globs: ["docs/**/*.md", "specs/**/*.md"],
  ...over,
});
const fileCalls = () => vi.mocked(fetch).mock.calls.map((c) => String(c[0])).filter((u) => u.includes("/context/file"));
const listCalls = (calls: { path: string }[]) => calls.filter((c) => c.path === "/repos/r1/context");

function setup(data: ContextListing | ApiErrorReply = listing(), loaded = true) {
  const calls = mockApi((_m, path) => {
    if (path === "/repos/r1/context") return data;
    if (path === "/repos/r1/context/file") return { path: "p", content: "# Body" };
    return {};
  });
  renderWithProviders(<ProjectContextView repoId="r1" repo={repo} reposLoaded={loaded} />);
  return calls;
}

beforeEach(() => {
  replace.mockReset();
  search = "";
});

describe("ProjectContextView", () => {
  it("shows the repository name and globs, and names the controls", async () => {
    setup();
    expect(await screen.findByText("acme/blog")).toBeInTheDocument();
    expect(await screen.findByText("docs/**/*.md")).toBeInTheDocument();
    expect(screen.getByText("specs/**/*.md")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Filter documents" })).toBeInTheDocument();
  });

  it("does not request the listing or show an empty state while repos load", () => {
    const calls = setup(listing(), false);
    expect(calls).toHaveLength(0);
    expect(screen.queryByText("No project documents found")).toBeNull();
  });

  it("shows an error and requests the listing again on Retry", async () => {
    const calls = setup(new ApiErrorReply(500, { error: "boom" }));
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    await waitFor(() => expect(listCalls(calls)).toHaveLength(2));
  });

  it("says the repository is not cloned", async () => {
    setup(listing({ documents: [], reason: "no_clone" }));
    expect(await screen.findByText("Repository not cloned")).toBeInTheDocument();
  });

  it("names the globs in the empty state", async () => {
    setup(listing({ documents: [] }));
    expect(await screen.findByText(/Nothing matched under docs\/\*\*\/\*\.md, specs\/\*\*\/\*\.md/)).toBeInTheDocument();
  });

  it("notes a truncated listing", async () => {
    setup(listing({ truncated: true }));
    expect(await screen.findByText(/only the first 1,000 documents/)).toBeInTheDocument();
  });

  it("filters the tree and reports no matches", async () => {
    setup();
    const box = await screen.findByRole("textbox", { name: "Filter documents" });
    fireEvent.change(box, { target: { value: "rate" } });
    expect(screen.getByRole("button", { name: "rate-limits.md" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "docs" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "specs" })).toBeNull();
    fireEvent.change(box, { target: { value: "zzz" } });
    expect(screen.getByText("No documents match “zzz”.")).toBeInTheDocument();
  });

  it("opens the first document by default without writing the URL", async () => {
    setup();
    expect(await screen.findByRole("heading", { name: "a.md" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Body" })).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("opens ?path= and expands its folders", async () => {
    search = "path=specs/x/b.md";
    setup();
    expect(await screen.findByRole("heading", { name: "b.md" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "specs" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "x" })).toHaveAttribute("aria-expanded", "true");
    expect(fileCalls()[0]).toContain("path=specs%2Fx%2Fb.md");
  });

  it("writes ?path= on click", async () => {
    setup();
    // The default document opens its folder.
    fireEvent.click(await screen.findByRole("button", { name: "rate-limits.md" }));
    expect(replace).toHaveBeenCalledWith("/repos/r1/context?path=docs%2Frate-limits.md");
  });

  it("shows Document not found for an unlisted path and keeps rows clickable", async () => {
    search = "path=gone.md";
    setup();
    expect(await screen.findByText("Document not found")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "docs" }));
    fireEvent.click(screen.getByRole("button", { name: "a.md" }));
    expect(replace).toHaveBeenCalledWith("/repos/r1/context?path=docs%2Fa.md");
  });

  it("Refresh requests the listing and the open file again, without a resync", async () => {
    const calls = setup();
    await screen.findByRole("heading", { name: "Body" });
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(listCalls(calls)).toHaveLength(2));
    await waitFor(() => expect(fileCalls()).toHaveLength(2));
    expect(calls.some((c) => c.path.includes("resync"))).toBe(false);
  });
});
