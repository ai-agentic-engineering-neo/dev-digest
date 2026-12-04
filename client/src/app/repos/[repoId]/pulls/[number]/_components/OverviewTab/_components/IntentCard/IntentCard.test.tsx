import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { PrIntentRecord } from "@devdigest/shared";
import prReview from "../../../../../../../../../../messages/en/prReview.json";

const mutate = vi.fn();
let data: PrIntentRecord | null | undefined;
let deriveError: Error | null = null;

vi.mock("@/lib/hooks/intent", () => ({
  usePrIntent: () => ({ data, isLoading: false, isError: false }),
  useDeriveIntent: () => ({ mutate, isPending: false, error: deriveError }),
}));

import { IntentCard } from "./IntentCard";

const FULL: PrIntentRecord = {
  pr_id: "pr1",
  intent: "Add rate limiting to public API endpoints to prevent abuse.",
  in_scope: ["Add middleware", "Apply to /api/public/*"],
  out_of_scope: ["Authentication changes"],
  risk_areas: [{ kind: "dependency", label: "New dependency: ioredis" }],
  confidence: "medium",
  confidence_score: 0.62,
  sources: [
    { kind: "title", ref: "title", status: "used" },
    { kind: "issue", ref: "#12", status: "used" },
    { kind: "spec", ref: "docs/rl.md", status: "truncated" },
    { kind: "spec", ref: "notion.so/team/rl", status: "not_fetched", note: "external link" },
    { kind: "issue", ref: "#99", status: "unreachable" },
  ],
  head_sha: "a1b2c3d4e5",
  stale: false,
  provider: "anthropic",
  model: "claude-haiku-5-5",
  tokens_in: 1200,
  tokens_out: 90,
  cost_usd: 0.0006,
  derived_at: "2026-12-01T00:00:00.000Z",
};

beforeEach(() => {
  data = undefined;
  deriveError = null;
});
afterEach(() => {
  cleanup();
  mutate.mockReset();
});

function renderCard(headSha = "a1b2c3d4e5") {
  render(
    <NextIntlClientProvider locale="en" messages={{ prReview }}>
      <IntentCard prId="pr1" headSha={headSha} />
    </NextIntlClientProvider>,
  );
}

describe("IntentCard", () => {
  it("full intent: scope, risks, sources, footer; Re-derive forces a new derivation", () => {
    data = FULL;
    renderCard();
    expect(screen.getByText("Add rate limiting to public API endpoints to prevent abuse.")).toBeInTheDocument();
    expect(screen.getByText("medium 0.62")).toBeInTheDocument();
    expect(screen.getByText("Apply to /api/public/*")).toBeInTheDocument();
    expect(screen.getByText("Authentication changes")).toBeInTheDocument();
    expect(screen.getByText("New dependency: ioredis")).toBeInTheDocument();
    expect(screen.getByText("Sources: title · issue #12 · spec docs/rl.md")).toBeInTheDocument();
    expect(screen.getByText("not fetched: notion.so/team/rl")).toBeInTheDocument();
    expect(screen.getByText("unreachable: issue #99")).toBeInTheDocument();
    expect(screen.getByText("anthropic/claude-haiku-5-5 · $0.0006 · for a1b2c3d")).toBeInTheDocument();
    expect(screen.queryByText("Outdated — head changed")).not.toBeInTheDocument();
    expect(screen.queryByRole("note")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Recompute/ }));
    expect(mutate).toHaveBeenCalledWith({ force: true });
  });

  it("low confidence shows the weak-hint banner; unknown cost renders a dash", () => {
    data = {
      ...FULL,
      confidence: "low",
      confidence_score: 0.3,
      cost_usd: null,
      sources: [{ kind: "branch", ref: "branch", status: "used" }],
    };
    renderCard();
    expect(screen.getByRole("note")).toHaveTextContent(
      "Inferred from branch & commits — no description, issue or spec. Treat as a weak hint.",
    );
    expect(screen.getByText("low 0.30")).toBeInTheDocument();
    expect(screen.getByText("anthropic/claude-haiku-5-5 · — · for a1b2c3d")).toBeInTheDocument();
  });

  it("stale: the head moved since derivation (server flag or a different head SHA)", () => {
    data = { ...FULL, stale: true };
    renderCard();
    expect(screen.getByText("Outdated — head changed")).toBeInTheDocument();
    cleanup();
    data = FULL;
    renderCard("ffff0000");
    expect(screen.getByText("Outdated — head changed")).toBeInTheDocument();
  });

  it("empty: explains auto-derivation and Derive intent triggers it; errors are shown", () => {
    data = null;
    deriveError = new Error("ANTHROPIC_API_KEY is not configured");
    renderCard();
    expect(screen.getByText("No intent yet — derived automatically on next review")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Recompute/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Derive intent/ }));
    expect(mutate).toHaveBeenCalledWith({ force: true });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Couldn’t derive the intent: ANTHROPIC_API_KEY is not configured",
    );
  });
});
