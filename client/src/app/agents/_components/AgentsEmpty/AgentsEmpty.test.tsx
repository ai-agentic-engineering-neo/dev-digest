import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { AgentsEmpty } from "./AgentsEmpty";

afterEach(cleanup);

describe("AgentsEmpty", () => {
  it("creates the first agent from the button or from a template", () => {
    const onCreate = vi.fn();
    renderWithProviders(<AgentsEmpty onCreate={onCreate} />);
    expect(screen.getByText("No agents yet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Create your first agent" }));
    fireEvent.click(screen.getByRole("button", { name: "Start from template" }));
    fireEvent.click(screen.getByRole("button", { name: "Architecture Reviewer" }));
    expect(onCreate).toHaveBeenCalledTimes(2);
  });
});
