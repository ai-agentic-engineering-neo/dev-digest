import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, within } from "@testing-library/react";
import type { PrIntentRecord } from "@devdigest/shared";
import { useIntentState } from "@/lib/hooks/intent";
import { mockApi, renderWithProviders, type ApiReply } from "@/test/render";
import { IntentCard } from "./IntentCard";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const RECORD: PrIntentRecord = {
  pr_id: "p1",
  intent: "Rate limit the [public API](https://evil.example)",
  in_scope: ["Token bucket"],
  out_of_scope: ["Admin routes"],
  confidence: "medium",
  sources: [
    { kind: "issue", ref: "#12", status: "used", truncated: false },
    { kind: "doc", ref: "specs/limit.md@abc1234", status: "not_found", truncated: false },
    { kind: "external", ref: "https://jira.example/AB-1", status: "not_fetched", truncated: false },
  ],
  conflicts: ["The issue names a different limit."],
  head_sha: "abc",
  provider: "openrouter",
  model: "deepseek/deepseek-v4-flash",
  tokens_in: 1200,
  tokens_out: 150,
  cost_usd: 0.0003,
  computed_at: "2026-11-29T00:00:00Z",
  stale: false,
};

const GET = "GET /pulls/p1/intent";
const POST = "POST /pulls/p1/intent";
const RECOMPUTE = "POST /pulls/p1/intent/recompute";
const found = (intent: PrIntentRecord | null): ApiReply => ({ body: { intent } });
const failure = (status: number, message: string): ApiReply => ({
  status,
  body: { error: { code: "x", message } },
});
const NOTICE = "Changes were made to this pull request after the intent was created.";

/** The card as the page mounts it: the page owns the intent state. `updatedAt: 0` = no PR data. */
function Page({ updatedAt = 1 }: { updatedAt?: number }) {
  const state = useIntentState("p1", { updatedAt, isFetching: false });
  return <IntentCard prId="p1" state={state} />;
}

const button = (name: string) => screen.getByRole("button", { name });

describe("IntentCard", () => {
  it("shows the quote, scope, confidence, sources and cost as plain text", async () => {
    mockApi({ [GET]: () => found(RECORD) });
    renderWithProviders(<Page />);

    expect(await screen.findByText(RECORD.intent)).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "In scope" })).getByText("Token bucket")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Out of scope" })).getByText("Admin routes")).toBeInTheDocument();
    expect(screen.getByText("Medium confidence")).toBeInTheDocument();
    expect(screen.getByText("Lowered because some linked sources were not read.")).toBeInTheDocument();

    const used = screen.getByRole("list", { name: "Used sources" });
    expect(within(used).getByText("Issue #12")).toBeInTheDocument();
    const missing = screen.getByRole("list", { name: "Missing sources" });
    expect(within(missing).getByText("Document specs/limit.md@abc1234")).toBeInTheDocument();
    expect(within(missing).getByText("not found")).toBeInTheDocument();
    const skipped = screen.getByRole("list", { name: "Not fetched" });
    expect(within(skipped).getByText("External link https://jira.example/AB-1")).toBeInTheDocument();

    expect(screen.getByText("The issue names a different limit.")).toBeInTheDocument();
    expect(screen.getByText("deepseek/deepseek-v4-flash · 1.2K→150 tokens · $0.0003")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(button("Recompute")).toBeEnabled();
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
  });

  it("shows progress during the first computation, then an error with Retry", async () => {
    let finish: (reply: ApiReply) => void = () => {};
    const http = mockApi({
      [GET]: () => found(null),
      [POST]: () => new Promise<ApiReply>((resolve) => (finish = resolve)),
    });
    renderWithProviders(<Page />);

    expect(await screen.findByText("Deriving the intent of this pull request…")).toBeInTheDocument();
    finish(failure(502, "Could not derive the PR intent. Try again."));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not derive the PR intent");

    fireEvent.click(button("Retry"));
    await screen.findByRole("status");
    finish(found(RECORD));
    expect(await screen.findByText(RECORD.intent)).toBeInTheDocument();
    expect(http.sent("POST", "/pulls/p1/intent")).toHaveLength(2);
  });

  it("shows the empty state, and asks for nothing, while the PR data is not there", () => {
    const http = mockApi({ [GET]: () => found(RECORD) });
    renderWithProviders(<Page updatedAt={0} />);

    expect(screen.getByText("No intent yet.")).toBeInTheDocument();
    expect(screen.getByText("It is derived once the pull request has loaded.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(http.requests).toHaveLength(0);
  });

  it("offers Retry when reading the stored intent fails, and computes nothing", async () => {
    let reads = 0;
    const http = mockApi({
      [GET]: () => (++reads === 1 ? failure(500, "Database is down") : found(RECORD)),
    });
    renderWithProviders(<Page />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Database is down");
    fireEvent.click(button("Retry"));

    expect(await screen.findByText(RECORD.intent)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(http.requests.map((r) => r.method)).toEqual(["GET", "GET"]);
  });

  it("renders Markdown and HTML from the model as literal text in every field", async () => {
    const item = "![pixel](https://evil.example/p.png)";
    const excluded = "<a href=\"https://evil.example\">click</a>";
    const conflict = "**see** https://evil.example";
    mockApi({
      [GET]: () =>
        found({ ...RECORD, in_scope: [item], out_of_scope: [excluded], conflicts: [conflict] }),
    });
    renderWithProviders(<Page />);

    expect(await screen.findByText(item)).toBeInTheDocument();
    expect(screen.getByText(excluded)).toBeInTheDocument();
    expect(screen.getByText(conflict)).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "pixel" })).not.toBeInTheDocument();
  });

  it("keeps a stale intent on screen and recomputes it from the button", async () => {
    let finish: (reply: ApiReply) => void = () => {};
    const http = mockApi({
      [GET]: () => found({ ...RECORD, stale: true }),
      [RECOMPUTE]: () => new Promise<ApiReply>((resolve) => (finish = resolve)),
    });
    renderWithProviders(<Page />);

    expect(await screen.findByText(NOTICE)).toBeInTheDocument();
    expect(screen.getByText("Outdated")).toBeInTheDocument();
    expect(screen.getByText(RECORD.intent)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Recompute" })).toHaveLength(1);

    fireEvent.click(button("Recompute"));
    expect(await screen.findByRole("button", { name: "Recomputing…" })).toBeDisabled();
    expect(screen.getByText(RECORD.intent)).toBeInTheDocument();
    finish(found({ ...RECORD, intent: "Fresh intent" }));

    expect(await screen.findByText("Fresh intent")).toBeInTheDocument();
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
    expect(http.requests.filter((r) => r.method === "POST")).toHaveLength(1);
  });

  it.each([
    [429, "Rate limit exceeded", "Too many recomputes. Wait a minute and try again."],
    [500, "No API key", "Could not get the intent. No API key"],
  ])("keeps the old intent and the mark after a %i on recompute", async (status, message, text) => {
    mockApi({
      [GET]: () => found({ ...RECORD, stale: true }),
      [RECOMPUTE]: () => failure(status, message),
    });
    renderWithProviders(<Page />);
    await screen.findByText(NOTICE);

    fireEvent.click(button("Recompute"));

    expect(await screen.findByRole("alert")).toHaveTextContent(text);
    expect(screen.getByText(RECORD.intent)).toBeInTheDocument();
    expect(screen.getByText(NOTICE)).toBeInTheDocument();
  });

  it("says when the intent was inferred from indirect data, with empty scope columns", async () => {
    mockApi({
      [GET]: () =>
        found({
          ...RECORD,
          confidence: "low",
          in_scope: [],
          out_of_scope: [],
          conflicts: [],
          cost_usd: null,
          sources: [
            { kind: "description", ref: null, status: "empty", truncated: false },
            { kind: "title", ref: null, status: "used", truncated: false },
            { kind: "commits", ref: null, status: "used", truncated: false },
          ],
        }),
    });
    renderWithProviders(<Page />);

    expect(
      await screen.findByText("Inferred from indirect data: Title, Commit messages."),
    ).toBeInTheDocument();
    expect(screen.getAllByText("None stated.")).toHaveLength(2);
    // Unknown cost is never shown as zero.
    expect(screen.getByText(/1\.2K→150 tokens · —$/)).toBeInTheDocument();
  });
});
