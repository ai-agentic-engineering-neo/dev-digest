import React from "react";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { PaneSkeleton } from "./PaneSkeleton";

afterEach(cleanup);

describe("PaneSkeleton", () => {
  it("renders the editor placeholder", () => {
    render(<PaneSkeleton />);
    expect(screen.getByTestId("agent-pane-skeleton")).toBeInTheDocument();
  });
});
