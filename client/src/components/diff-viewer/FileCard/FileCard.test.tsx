import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import type { PrFile } from "@/lib/types";
import { renderWithProviders } from "@/test/render";
import { FileCard } from "./FileCard";

// Big enough to start collapsed, so a focus has to open it.
const FILE: PrFile = {
  path: "src/app.ts",
  additions: 5000,
  deletions: 0,
  patch: "@@ -5,2 +6,3 @@\n before\n+added line\n after",
};

const scrollIntoView = vi.fn();

beforeEach(() => {
  scrollIntoView.mockReset();
  Element.prototype.scrollIntoView = scrollIntoView;
});
afterEach(cleanup);

const header = () => screen.getByRole("button", { name: /src\/app\.ts/ });

describe("FileCard focus", () => {
  it("client AC-15, AC-16: a focused file opens, scrolls the rendered line (not the header) into view and marks it", () => {
    renderWithProviders(<FileCard file={FILE} focused focusLine={7} />);

    expect(header()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("added line")).toBeInTheDocument();
    const marker = screen.getByLabelText("Jump target");
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    const target = scrollIntoView.mock.contexts[0] as HTMLElement;
    expect(target).not.toBe(header());
    expect(target.contains(marker) || marker.contains(target)).toBe(true);
    expect(target.textContent).toContain("added line");
  });

  it("client AC-17: a line outside the hunks scrolls the file header into view and marks nothing", () => {
    renderWithProviders(<FileCard file={FILE} focused focusLine={99} />);

    expect(header()).toHaveAttribute("aria-expanded", "true");
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0]).toBe(header());
    expect(screen.queryByLabelText("Jump target")).not.toBeInTheDocument();
  });

  it("client AC-15: an unfocused large file stays collapsed and nothing scrolls", () => {
    renderWithProviders(<FileCard file={FILE} />);

    expect(header()).toHaveAttribute("aria-expanded", "false");
    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Jump target")).not.toBeInTheDocument();
  });
});
