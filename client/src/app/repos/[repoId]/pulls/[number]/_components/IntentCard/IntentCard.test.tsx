import { describe, it, expect, afterEach } from "vitest";
import { cleanup, screen, waitFor, fireEvent } from "@testing-library/react";
import type { PrIntentRecord, PrIntentResponse } from "@devdigest/shared";
import { renderWithProviders, mockApi, ApiErrorReply } from "@/test/render";
import { IntentCard } from "./IntentCard";

afterEach(cleanup);

const RECORD: PrIntentRecord = {
  pr_id: "pr1",
  intent: "Rate limit the public API so abusive clients cannot overload it.",
  in_scope: ["limiter middleware"],
  out_of_scope: [],
  status: "ready",
  change_type: "feature",
  confidence: "explicit",
  sources: [
    { kind: "doc", label: "docs/plans/x.md", url: "https://github.com/acme/api/blob/main/docs/plans/x.md", ref: "abc", fetched: true, chars: 100, note: null },
    { kind: "issue", label: "#4", url: "javascript:alert(1)", ref: null, fetched: false, chars: 0, note: "other repository" },
  ],
  input_hash: "h",
  head_sha: "abc",
  provider: "openrouter",
  model: "openai/gpt-4.1-mini",
  tokens_in: 1200,
  tokens_out: 180,
  cost_usd: 0.0004,
  total_cost_usd: 0.0004,
  error: null,
  created_at: new Date().toISOString(),
};

const reply = (res: PrIntentResponse) => () => res;

describe("IntentCard", () => {
  it("shows the stored intent, scope, confidence and only safe source links", async () => {
    mockApi(reply({ intent: RECORD, stale: false }));
    renderWithProviders(<IntentCard prId="pr1" />);
    expect(await screen.findByText(/Rate limit the public API/)).toBeInTheDocument();
    expect(screen.getByText("From linked docs/issues")).toBeInTheDocument();
    expect(screen.getByText("Feature")).toBeInTheDocument();
    expect(screen.getByText("limiter middleware")).toBeInTheDocument();
    expect(screen.queryByText("Out of scope")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "docs/plans/x.md" })).toHaveAttribute(
      "href",
      "https://github.com/acme/api/blob/main/docs/plans/x.md",
    );
    expect(screen.queryByRole("link", { name: "#4" })).not.toBeInTheDocument();
    expect(screen.getByText(/not fetched — other repository/)).toBeInTheDocument();
  });

  it("shows the stale notice", async () => {
    mockApi(reply({ intent: RECORD, stale: true }));
    renderWithProviders(<IntentCard prId="pr1" />);
    expect(await screen.findByText(/The PR changed since this intent was derived/)).toBeInTheDocument();
  });

  it("empty state: Derive now posts the recompute once and shows the result", async () => {
    let derived = false;
    const calls = mockApi((method) => {
      if (method === "POST") {
        derived = true;
        return { intent: RECORD, stale: false };
      }
      return { intent: derived ? RECORD : null, stale: false };
    });
    renderWithProviders(<IntentCard prId="pr1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Derive now" }));
    expect(await screen.findByText(/Rate limit the public API/)).toBeInTheDocument();
    expect(calls.filter((c) => c.method === "POST")).toEqual([
      { method: "POST", path: "/pulls/pr1/intent/recompute", body: {} },
    ]);
  });

  it("failed record: shows the error and Recompute, not an intent", async () => {
    mockApi(reply({ intent: { ...RECORD, status: "failed", intent: "", error: "schema invalid" }, stale: false }));
    renderWithProviders(<IntentCard prId="pr1" />);
    expect(await screen.findByText(/schema invalid/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recompute" })).toBeInTheDocument();
  });

  it("shows a recompute error inline", async () => {
    mockApi((method) =>
      method === "POST"
        ? new ApiErrorReply(502, { error: { code: "external_service_error", message: "model down" } })
        : { intent: RECORD, stale: false },
    );
    renderWithProviders(<IntentCard prId="pr1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Recompute" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/Could not derive the intent/));
    expect(screen.getByRole("alert")).toHaveTextContent(/model down/);
  });
});
