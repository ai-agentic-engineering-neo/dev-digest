/* OverviewTab — step B (AC-B5, M1): Intent and Blast radius sit side by side in one grid.
   jsdom has no layout, so this checks the DOM contract only: both sections share one parent
   that is a grid container; wrapping on a narrow screen is left to the e2e/browser check.
   Prop assumed from plan step 19: `repoId`. */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup } from "@testing-library/react";
import type { IntentState } from "@/lib/hooks/intent";
import { mockApi, renderWithProviders } from "@/test/render";
import { OverviewTab } from "./OverviewTab";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const NO_INTENT = {
  record: null,
  isAvailable: false,
  isComputing: false,
  error: null,
  retry: () => {},
} as unknown as IntentState;

describe("OverviewTab", () => {
  it("puts the Intent and Blast radius cards into one two-column grid (AC-B5)", async () => {
    mockApi({
      "GET /pulls/p1/blast": () => ({
        body: { changed_symbols: [], downstream: [], summary: "0 changed symbols", degraded: false },
      }),
    });
    renderWithProviders(
      <OverviewTab
        prId="p1"
        prBody="Why this change"
        intent={NO_INTENT}
        prUpdatedAt={1}
        repoFullName="acme/blast"
        headSha="head1"
        repoId="r1"
      />,
    );

    const intent = await screen.findByRole("region", { name: "Intent" });
    const blast = await screen.findByRole("region", { name: "Blast radius" });

    expect(intent.parentElement).toBe(blast.parentElement);
    const grid = intent.parentElement as HTMLElement;
    const style = getComputedStyle(grid);
    expect(style.display).toBe("grid");
    expect(style.gridTemplateColumns).not.toBe("");
    // The PR description stays below the grid, full width.
    expect(grid.contains(screen.getByText("Why this change"))).toBe(false);
  });
});
