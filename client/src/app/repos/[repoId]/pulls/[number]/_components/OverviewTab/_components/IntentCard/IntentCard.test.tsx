import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { PrIntentRecord, PrIntentResponse } from "@devdigest/shared";
import brief from "../../../../../../../../../../messages/en/brief.json";
import { ApiError } from "@/lib/api";

// Hooks mocked by alias (client/INSIGHTS.md): the card is under test, not React Query.
const queryState = vi.fn();
const deriveState = vi.fn();
const mutate = vi.fn();
vi.mock("@/lib/hooks/intent", () => ({
  usePrIntent: () => queryState(),
  useDeriveIntent: () => ({ mutate, isPending: false, isError: false, error: null, ...deriveState() }),
}));

import { IntentCard } from "./IntentCard";

const INTENT: PrIntentRecord = {
  pr_id: "pr1",
  head_sha: "abc1234ffffffff",
  summary: "Add rate limiting to public API endpoints to prevent abuse from unauthenticated clients.",
  in_scope: ["Add middleware for rate limiting", "Apply to /api/public/* routes"],
  out_of_scope: ["Authentication changes"],
  confidence: "medium",
  sources: [
    { kind: "description", ref: "PR #482", status: "fetched", chars: 420 },
    { kind: "spec", ref: "https://acme.atlassian.net/browse/PAY-12", status: "unavailable", reason: "not a GitHub link" },
  ],
  missing_context: ["Jira ticket PAY-12 could not be fetched"],
  provider: "openrouter",
  model: "google/gemini-2.5-flash-lite",
  derived_at: "2026-11-30T10:00:00.000Z",
  trace: null,
};

const loaded = (data: PrIntentResponse) => ({ isPending: false, isError: false, data, refetch: vi.fn() });

function renderCard() {
  return render(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ brief }}>
      <IntentCard prId="pr1" />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  deriveState.mockReturnValue({});
});
afterEach(cleanup);

describe("IntentCard", () => {
  it("shows a fresh intent: summary, scope lists, confidence, sources and missing context; Re-derive forces", () => {
    queryState.mockReturnValue(loaded({ intent: INTENT, stale: false, current_head_sha: INTENT.head_sha }));
    renderCard();

    expect(screen.getByText(INTENT.summary)).toBeInTheDocument();
    const inScope = screen.getByRole("list", { name: "In scope" });
    expect(within(inScope).getAllByRole("listitem")).toHaveLength(2);
    expect(within(screen.getByRole("list", { name: "Out of scope" })).getByText("Authentication changes")).toBeInTheDocument();
    expect(screen.getByText("Medium confidence")).toBeInTheDocument();

    const sources = within(screen.getByRole("list", { name: "Sources" }));
    expect(sources.getByText("Description")).toBeInTheDocument();
    expect(sources.getByText("fetched")).toBeInTheDocument();
    expect(sources.getByTitle("not a GitHub link")).toHaveTextContent("unavailable");

    expect(screen.getByRole("note")).toHaveTextContent("Jira ticket PAY-12 could not be fetched");
    expect(screen.queryByText("Stale")).not.toBeInTheDocument();
    expect(screen.getByText(/Derived by google\/gemini-2\.5-flash-lite/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Re-derive" }));
    expect(mutate).toHaveBeenCalledWith({ force: true });
  });

  it("marks a stale intent with both short SHAs and shows a dash for an empty list", () => {
    queryState.mockReturnValue(
      loaded({
        intent: { ...INTENT, out_of_scope: [], missing_context: [] },
        stale: true,
        current_head_sha: "def5678aaaaaaa",
      }),
    );
    renderCard();

    expect(screen.getByText("Stale")).toBeInTheDocument();
    expect(screen.getByText("derived for abc1234, head is def5678")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Out of scope" })).not.toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("offers Derive now without force when no intent is stored, and shows the error envelope message on failure", () => {
    queryState.mockReturnValue(loaded({ intent: null, stale: false, current_head_sha: "def5678" }));
    deriveState.mockReturnValue({
      isError: true,
      error: new ApiError("OPENROUTER_API_KEY is not configured", 500, "config_error"),
    });
    renderCard();

    expect(screen.getByText("Derived automatically when a review starts")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Derive now" }));
    expect(mutate).toHaveBeenCalledWith({});

    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't derive the PR intent");
    expect(screen.getByRole("alert")).toHaveTextContent("OPENROUTER_API_KEY is not configured");
  });

  it("disables the action while deriving", () => {
    queryState.mockReturnValue(loaded({ intent: INTENT, stale: true, current_head_sha: "def5678" }));
    deriveState.mockReturnValue({ isPending: true });
    renderCard();

    expect(screen.getByRole("button", { name: "Re-derive" })).toBeDisabled();
    expect(screen.getByText(INTENT.summary)).toBeInTheDocument();
  });

  it("shows a skeleton while loading and an error with retry when the query fails", () => {
    queryState.mockReturnValue({ isPending: true, isError: false });
    renderCard();
    expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
    cleanup();

    const refetch = vi.fn();
    queryState.mockReturnValue({ isPending: false, isError: true, refetch });
    renderCard();
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load the PR intent");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("keeps the loaded intent when a background refetch fails", () => {
    queryState.mockReturnValue({
      ...loaded({ intent: INTENT, stale: false, current_head_sha: INTENT.head_sha }),
      isError: true,
    });
    renderCard();
    expect(screen.getByText(INTENT.summary)).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load the PR intent")).not.toBeInTheDocument();
  });
});
