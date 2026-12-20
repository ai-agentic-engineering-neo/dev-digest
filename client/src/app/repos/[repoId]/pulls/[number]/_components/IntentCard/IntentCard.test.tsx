import { describe, it, expect, afterEach } from "vitest";
import { cleanup, screen, fireEvent, within } from "@testing-library/react";
import type { PrIntentRecord } from "@devdigest/shared";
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
  risk_areas: [
    { kind: "security", label: "Auth surface touched", paths: ["src/auth.ts"] },
    { kind: "dependency", label: "New dependency: ioredis", paths: ["package.json"] },
  ],
  created_at: new Date().toISOString(),
};

describe("IntentCard", () => {
  it("shows the stored intent with safe source links and the stale notice; a failed recompute shows inline", async () => {
    mockApi((method) =>
      method === "POST"
        ? new ApiErrorReply(502, { error: { code: "external_service_error", message: "model down" } })
        : { intent: RECORD, stale: true },
    );
    renderWithProviders(<IntentCard prId="pr1" />);
    expect(await screen.findByText(/Rate limit the public API/)).toBeInTheDocument();
    expect(screen.getByText("From linked docs/issues")).toBeInTheDocument();
    expect(screen.getByText("Feature")).toBeInTheDocument();
    expect(screen.getByText("limiter middleware")).toBeInTheDocument();
    expect(screen.getByText("Out of scope")).toBeInTheDocument();
    expect(screen.getByText("None stated")).toBeInTheDocument();
    expect(screen.getByText("Auth surface touched")).toBeInTheDocument();
    expect(screen.getByText("New dependency: ioredis")).toBeInTheDocument();
    const risks = screen.getByRole("list", { name: "Risk areas" });
    expect(within(risks).getAllByRole("listitem")).toHaveLength(2);
    const chip = within(risks).getByTitle(/Security/);
    expect(chip).toHaveTextContent("Auth surface touched");
    expect(chip).toHaveAttribute("title", expect.stringContaining("src/auth.ts"));
    fireEvent.click(screen.getByText("Sources (2)"));
    expect(screen.getByRole("link", { name: "docs/plans/x.md" })).toHaveAttribute(
      "href",
      "https://github.com/acme/api/blob/main/docs/plans/x.md",
    );
    expect(screen.queryByRole("link", { name: "#4" })).not.toBeInTheDocument();
    expect(screen.getByText(/not fetched — other repository/)).toBeInTheDocument();
    expect(screen.getByText(/The PR changed since this intent was derived/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Recompute" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Could not derive the intent/);
    expect(alert).toHaveTextContent(/model down/);
  });

  it("shows no risk-areas heading when there are none", async () => {
    mockApi(() => ({ intent: { ...RECORD, risk_areas: [] }, stale: false }));
    renderWithProviders(<IntentCard prId="pr1" />);
    expect(await screen.findByText(/Rate limit the public API/)).toBeInTheDocument();
    expect(screen.queryByText("Risk areas")).not.toBeInTheDocument();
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

  it("client AC-13: hideRiskAreas hides the risk-area chips, and without it they show", async () => {
    mockApi(() => ({ intent: RECORD, stale: false }));
    const view = renderWithProviders(<IntentCard prId="pr1" hideRiskAreas />);
    expect(await screen.findByText(/Rate limit the public API/)).toBeInTheDocument();
    expect(screen.queryByText("Auth surface touched")).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Risk areas" })).not.toBeInTheDocument();

    view.rerender(<IntentCard prId="pr1" />);
    expect(await screen.findByText("Auth surface touched")).toBeInTheDocument();
  });

  it("failed record: shows the error and Recompute, not an intent", async () => {
    mockApi(() => ({ intent: { ...RECORD, status: "failed", intent: "", error: "schema invalid" }, stale: false }));
    renderWithProviders(<IntentCard prId="pr1" />);
    expect(await screen.findByText(/schema invalid/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recompute" })).toBeInTheDocument();
    expect(screen.queryByText(/Rate limit the public API/)).not.toBeInTheDocument();
  });
});
