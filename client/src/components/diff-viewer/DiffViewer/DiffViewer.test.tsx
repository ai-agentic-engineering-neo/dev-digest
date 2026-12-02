import { describe, it, expect, afterEach } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { DiffViewer } from "./DiffViewer";
import { makeFile, renderWithIntl, shell } from "../test-utils";

afterEach(cleanup);

describe("DiffViewer (characterization)", () => {
  it("shows the empty state without files", () => {
    renderWithIntl(<DiffViewer files={[]} />);
    expect(screen.getByText(shell.diffViewer.noChangedFiles)).toBeInTheDocument();
  });

  it("renders one card per file", () => {
    renderWithIntl(<DiffViewer files={[makeFile({ path: "a.ts" }), makeFile({ path: "b.ts" })]} />);
    expect(screen.getByText("a.ts")).toBeInTheDocument();
    expect(screen.getByText("b.ts")).toBeInTheDocument();
  });
});
