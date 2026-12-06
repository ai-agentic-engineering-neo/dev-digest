import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import type { ContextDocument } from "@devdigest/shared";
import { buildDocTree } from "../../helpers";
import { DocTree } from "./DocTree";

const doc = (path: string): ContextDocument => ({
  path,
  type: "doc",
  title: path,
  size_bytes: 1,
  tokens: 1,
  used_by: [],
  used_by_count: 0,
});
const nodes = buildDocTree([doc("b.md"), doc("docs/z.md"), doc("a.md")]);

describe("DocTree", () => {
  it("renders folders before files in order", () => {
    render(
      <DocTree nodes={nodes} expanded={new Set()} onToggleFolder={() => {}} selectedPath={null} onSelect={() => {}} />,
    );
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["docs", "a.md", "b.md"]);
  });

  it("toggles a folder and reports aria-expanded", () => {
    const toggle = vi.fn();
    const { rerender } = render(
      <DocTree nodes={nodes} expanded={new Set()} onToggleFolder={toggle} selectedPath={null} onSelect={() => {}} />,
    );
    const folder = screen.getByRole("button", { name: "docs" });
    expect(folder).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(folder);
    expect(toggle).toHaveBeenCalledWith("docs");
    rerender(
      <DocTree nodes={nodes} expanded={new Set(["docs"])} onToggleFolder={toggle} selectedPath={null} onSelect={() => {}} />,
    );
    expect(screen.getByRole("button", { name: "docs" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "z.md" })).toHaveAttribute("title", "docs/z.md");
  });

  it("marks the selected file and reports a click", () => {
    const onSelect = vi.fn();
    render(
      <DocTree nodes={nodes} expanded={new Set()} onToggleFolder={() => {}} selectedPath="a.md" onSelect={onSelect} />,
    );
    expect(screen.getByRole("button", { name: "a.md" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: "b.md" })).not.toHaveAttribute("aria-current");
    fireEvent.click(screen.getByRole("button", { name: "b.md" }));
    expect(onSelect).toHaveBeenCalledWith("b.md");
  });
});
