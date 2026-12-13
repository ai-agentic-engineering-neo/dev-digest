/**
 * PRRow — the COST column shows the PR's latest-review-round cost (compact
 * badge), and a dash — never "$0.00" — when the PR has no cost data.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { PrMeta } from "@/lib/types";
import messages from "@messages/en/prReview.json";
import { PRRow } from "./PRRow";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

afterEach(cleanup);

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
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      <PRRow pr={pullRequest} repoId="repo-1" />
    </NextIntlClientProvider>,
  );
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
});
