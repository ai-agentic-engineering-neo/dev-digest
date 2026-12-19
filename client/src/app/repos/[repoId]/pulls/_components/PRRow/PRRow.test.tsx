/**
 * PRRow — the COST column shows the total cost of the PR's completed runs
 * (compact badge), and a dash — never "$0.00" — when the PR has no cost data.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import type { PrMeta } from "@/lib/types";
import { PRRow } from "./PRRow";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  push.mockClear();
});

function pr(overrides: Partial<PrMeta>): PrMeta {
  return {
    id: "pr-1",
    number: 482,
    title: "Add rate limiting to public API endpoints",
    author: "marisa.koch",
    branch: "feat/rate-limit-public",
    base: "main",
    head_sha: "a1b2c3d4",
    additions: 247,
    deletions: 38,
    files_count: 9,
    status: "needs_review",
    opened_at: null,
    updated_at: null,
    score: 61,
    ...overrides,
  };
}

function renderRow(pullRequest: PrMeta) {
  return renderWithProviders(<PRRow pr={pullRequest} repoId="repo-1" />);
}

describe("PRRow cost column", () => {
  it("shows the compact cost when the PR has one", () => {
    renderRow(pr({ cost_usd: 0.014 }));
    expect(screen.getByTestId("run-cost-badge").textContent).toBe("$0.014");
  });

  it("shows a dash, not $0.00, when the PR has no cost data", () => {
    renderRow(pr({ cost_usd: null, score: null }));
    expect(screen.getByTestId("run-cost-badge").textContent).toBe("—");
  });

  it("explains in a tooltip that the cost covers all completed reviews", () => {
    renderRow(pr({ cost_usd: 0.014 }));

    expect(screen.getByTitle("Total cost of all completed reviews")).toHaveTextContent("$0.014");
  });
});

describe("PRRow findings column", () => {
  const findings: NonNullable<PrMeta["findings"]> = [
    {
      id: "f1",
      severity: "CRITICAL",
      category: "security",
      title: "Hardcoded Stripe secret key",
      file: "src/config.ts",
      start_line: 12,
      end_line: 12,
      rationale: "A live key is committed.",
      confidence: 0.98,
    },
    {
      id: "f2",
      severity: "SUGGESTION",
      category: "style",
      title: "Extract magic number",
      file: "src/limit.ts",
      start_line: 28,
      end_line: 28,
      rationale: "3600 appears twice.",
      confidence: 0.62,
    },
  ];

  it("shows the latest round's counts; clicking them opens the popover without opening the PR", () => {
    renderRow(pr({ findings }));

    fireEvent.click(screen.getByRole("button", { name: "Show findings: 1 critical, 1 suggestion" }));

    expect(screen.getByRole("dialog", { name: "2 findings" })).toHaveTextContent("Hardcoded Stripe secret key");
    expect(push).not.toHaveBeenCalled();
  });

  it("clicking elsewhere on the row still opens the PR", () => {
    renderRow(pr({ findings }));

    fireEvent.click(screen.getByText("Add rate limiting to public API endpoints"));

    expect(push).toHaveBeenCalledWith("/repos/repo-1/pulls/482");
  });

  it("shows a dash when the PR was never reviewed or has no findings", () => {
    renderRow(pr({ findings: null }));
    expect(screen.queryByRole("button", { name: /show findings/i })).not.toBeInTheDocument();

    cleanup();

    renderRow(pr({ findings: [] }));
    expect(screen.queryByRole("button", { name: /show findings/i })).not.toBeInTheDocument();
  });
});
