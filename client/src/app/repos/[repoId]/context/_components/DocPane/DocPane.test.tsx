import { describe, it, expect } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import type { ContextDocument } from "@devdigest/shared";
import { ApiErrorReply, mockApi, renderWithProviders } from "@/test/render";
import { DocPane } from "./DocPane";

const doc = (used: { id: string; name: string }[] = []): ContextDocument => ({
  path: "specs/x/a.md",
  type: "spec",
  title: "A",
  size_bytes: 1,
  tokens: 1,
  used_by: used,
  used_by_count: used.length,
});
const agents = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `a${i + 1}`, name: `Agent ${i + 1}` }));
const file = (content: string) => ({ path: "specs/x/a.md", content });

describe("DocPane", () => {
  it("renders markdown without images, with name and path", async () => {
    mockApi(() => file('# T\n\n<img src="x" onerror="alert(1)">'));
    const { container } = renderWithProviders(<DocPane repoId="r1" selection={{ kind: "doc", doc: doc() }} />);
    expect(await screen.findByRole("heading", { name: "T" })).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("heading", { name: "a.md" })).toBeInTheDocument();
    expect(screen.getByText("specs/x/a.md")).toBeInTheDocument();
  });

  it("shows a loading state while the file is pending", () => {
    mockApi(() => new Promise(() => {}));
    renderWithProviders(<DocPane repoId="r1" selection={{ kind: "doc", doc: doc() }} />);
    expect(screen.queryByRole("heading", { name: "T" })).toBeNull();
    expect(screen.queryByText("Document not found")).toBeNull();
  });

  it.each([
    [0, "Not used by any agent"],
    [1, "Used by 1 agent"],
    [3, "Used by 3 agents"],
  ])("states the used-by count for %i", async (n, text) => {
    mockApi(() => file("x"));
    renderWithProviders(<DocPane repoId="r1" selection={{ kind: "doc", doc: doc(agents(n)) }} />);
    expect(await screen.findByText(text)).toBeInTheDocument();
    if (n === 0) expect(screen.queryByRole("button", { name: text })).toBeNull();
  });

  it("lists the agents with links to their context tab", async () => {
    mockApi(() => file("x"));
    renderWithProviders(<DocPane repoId="r1" selection={{ kind: "doc", doc: doc(agents(3)) }} />);
    fireEvent.click(await screen.findByRole("button", { name: "Used by 3 agents" }));
    expect(screen.getByRole("link", { name: "Agent 1" })).toHaveAttribute("href", "/agents/a1?tab=context");
  });

  it("shows not found for a 404 and the preview error for a 500", async () => {
    mockApi(() => new ApiErrorReply(404, { error: "gone" }));
    const first = renderWithProviders(<DocPane repoId="r1" selection={{ kind: "doc", doc: doc() }} />);
    expect(await screen.findByText("Document not found")).toBeInTheDocument();
    first.unmount();
    mockApi(() => new ApiErrorReply(500, { error: "boom" }));
    renderWithProviders(<DocPane repoId="r1" selection={{ kind: "doc", doc: doc() }} />);
    expect(await screen.findByText("Couldn’t load the document")).toBeInTheDocument();
  });

  it("shows not found for an unlisted selection", () => {
    renderWithProviders(<DocPane repoId="r1" selection={{ kind: "notFound" }} />);
    expect(screen.getByText("Document not found")).toBeInTheDocument();
  });
});
