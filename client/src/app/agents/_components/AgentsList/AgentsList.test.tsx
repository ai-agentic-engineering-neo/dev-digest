import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import type { Agent } from "@devdigest/shared";
import { renderWithProviders } from "@/test/render";
import { AgentsList } from "./AgentsList";

afterEach(cleanup);

const AGENTS = [
  { id: "ag1", name: "Security Reviewer", description: "secrets", model: "gpt-4.1", enabled: true },
  { id: "ag2", name: "Mentor", description: "teaching", model: "o1", enabled: false },
] as Agent[];

function setup() {
  const props = { onRetry: vi.fn(), onSelect: vi.fn(), onToggle: vi.fn(), onCreate: vi.fn() };
  renderWithProviders(<AgentsList agents={AGENTS} isLoading={false} isError={false} activeId="ag1" {...props} />);
  return props;
}

describe("AgentsList", () => {
  it("filters by the search and says when nothing matches", () => {
    setup();
    const search = screen.getByPlaceholderText("Search agents…");
    fireEvent.change(search, { target: { value: "teach" } });
    expect(screen.queryByText("Security Reviewer")).not.toBeInTheDocument();
    expect(screen.getByText("Mentor")).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "zzz" } });
    expect(screen.getByText("No agents match the search.")).toBeInTheDocument();
  });

  it("selects and toggles an agent independently", () => {
    const props = setup();
    fireEvent.click(screen.getByText("Mentor"));
    expect(props.onSelect).toHaveBeenCalledWith("ag2");
    fireEvent.click(screen.getByRole("switch", { name: "Enable Mentor" }));
    expect(props.onToggle).toHaveBeenCalledWith("ag2", true);
    expect(props.onSelect).toHaveBeenCalledTimes(1);
  });

  it("offers creating from scratch and from a template", () => {
    const props = setup();
    for (const item of ["Create from scratch", "Conformance Checker"]) {
      fireEvent.click(screen.getByRole("button", { name: "Add Agent" }));
      fireEvent.click(screen.getByRole("button", { name: item }));
    }
    expect(props.onCreate).toHaveBeenCalledTimes(2);
  });
});
