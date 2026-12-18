import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen as rtlScreen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { BriefErrorCode, BriefGeneration, PrBriefState, PrRiskBrief, ReviewRecord } from "@devdigest/shared";
import { formatTokens, formatUsd, formatUsdExact } from "@/lib/format";
import { notify } from "@/lib/toast";
import { fetchCalls, mockFetch } from "@/app/skills/_components/test-utils";
import { PrBriefCard } from "./PrBriefCard";

/** Missing elements fail as plain assertion errors (not TestingLibraryElementError), so an unimplemented behaviour reads as an assertion failure. */
function guard<T extends object>(queries: T): T {
  return new Proxy(queries, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof prop !== "string" || typeof value !== "function" || !/^(get|find)(All)?By/.test(prop)) return value;
      const fail = (e: unknown): never => {
        if (e instanceof Error && e.name === "TestingLibraryElementError") expect.fail(e.message.split("\n")[0]);
        throw e;
      };
      return (...args: unknown[]) => {
        try {
          const out = (value as (...a: unknown[]) => unknown).apply(target, args);
          return out instanceof Promise ? out.catch(fail) : out;
        } catch (e) {
          return fail(e);
        }
      };
    },
  });
}
const screen = guard(rtlScreen);


// Translations resolve to their full key (+ params as JSON) so the test pins which key is used, not the English copy.
vi.mock("next-intl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl")>();
  const make = (ns?: string) => {
    const t = (key: string, values?: Record<string, unknown>) =>
      `${ns ? `${ns}.` : ""}${key}${values ? ` ${JSON.stringify(values)}` : ""}`;
    return Object.assign(t, { rich: t, raw: t, has: () => true });
  };
  return { ...actual, useTranslations: make };
});

const h = vi.hoisted(() => ({
  query: {} as Record<string, unknown>,
  reviews: [] as unknown[],
  refetch: vi.fn(),
}));

// Only the reads are mocked; the generate mutation is the real hook over a stubbed fetch (see mockFetch below).
vi.mock("@/lib/hooks/brief", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/hooks/brief")>();
  return { ...actual, usePrBrief: () => h.query };
});
vi.mock("@/lib/hooks/reviews", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/hooks/reviews")>();
  return { ...actual, usePrReviews: () => ({ data: h.reviews, isLoading: false, isError: false, refetch: vi.fn() }) };
});

const key = (k: string) => new RegExp(`brief\\.${k.replace(/\./g, "\\.")}(?![\\w.])`);
const GENERATE_OR_REGENERATE = /brief\.(generate|regenerate)(?![\w.])/;

const PR_ID = "9b1e8f52-3c4d-4a6e-8f10-2d3c4b5a6e7f";
const HEAD = "abcdef1234567";
const OLD_HEAD = "1111111222222";
const REPO = "acme/payments-api";
const POST = `POST /pulls/${PR_ID}/brief`;

const coverage = (over: Partial<PrRiskBrief["coverage"]> = {}): PrRiskBrief["coverage"] => ({
  llm: "ok",
  error: null,
  input_tokens_estimated: 4100,
  shed: { project_context: 0, description: 0, issues: 0, callers: 0, symbols: 0, files: 0, hunks: 0, findings: 0 },
  dropped: { risks: 0, focus: 0, text: 0, paths: 0 },
  adjusted: { severity: 0 },
  trimmed: { refs: 0, explanations: 0, reasons: 0, focus: 0, risks: 0 },
  files_without_patch: 0,
  redactions: { input: {}, output: {} },
  ...over,
});

const brief = (over: Partial<PrRiskBrief> = {}): PrRiskBrief => ({
  schema_version: 1,
  head_sha: OLD_HEAD,
  files_head_sha: OLD_HEAD,
  summary: "Moves session handling into a new module.",
  risks: [],
  review_focus: [],
  sources: [{ kind: "diff", status: "used", reason: null }],
  coverage: coverage(),
  generated_at: new Date(Date.now() - 3 * 3600_000).toISOString(),
  provider: "openai",
  model: "gpt-4o-mini",
  tokens_in: 8200,
  tokens_out: 1300,
  cost_usd: 0.0123,
  ...over,
});

const generation = (status: BriefGeneration["status"], error: BriefErrorCode | null = null): BriefGeneration => ({
  generation_id: "g1",
  status,
  error,
  requested_at: "2026-01-01T00:00:00Z",
  started_at: null,
  finished_at: null,
});

const state = (over: Partial<PrBriefState> = {}): PrBriefState => ({
  brief: brief(),
  latest_generation: generation("succeeded"),
  stale: false,
  stale_reasons: [],
  pr_head_sha: HEAD,
  ...over,
});

function setQuery(kind: "pending" | "error" | "data", data?: PrBriefState) {
  h.query = {
    data: kind === "data" ? data : undefined,
    isLoading: kind === "pending",
    isPending: kind === "pending",
    isFetching: kind === "pending",
    isError: kind === "error",
    isSuccess: kind === "data",
    status: kind === "pending" ? "pending" : kind === "error" ? "error" : "success",
    error: kind === "error" ? new Error("boom") : null,
    refetch: h.refetch,
  };
}

const review = (over: Partial<ReviewRecord> = {}): ReviewRecord =>
  ({
    id: "rv1",
    pr_id: PR_ID,
    agent_id: "a1",
    run_id: null,
    agent_name: "SecurityBot",
    kind: "review",
    verdict: "request_changes",
    summary: "The review summary text.",
    score: 72,
    model: null,
    head_sha: HEAD,
    created_at: "2026-01-02T00:00:00Z",
    cost_usd: 9.99,
    tokens_in: 1,
    tokens_out: 1,
    findings: [
      { id: "f1", severity: "CRITICAL", dismissed_at: null },
      { id: "f2", severity: "CRITICAL", dismissed_at: "2026-01-03T00:00:00Z" },
      { id: "f3", severity: "WARNING", dismissed_at: null },
    ],
    ...over,
  }) as unknown as ReviewRecord;

function renderCard(onNavigateRef = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <PrBriefCard prId={PR_ID} prHeadSha={HEAD} repoFullName={REPO} onNavigateRef={onNavigateRef as never} />
    </QueryClientProvider>,
  );
}

const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

beforeEach(() => {
  h.reviews = [];
  h.refetch.mockReset();
  setQuery("data", state());
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("PrBriefCard: loading, never, generating", () => {
  it("AC-47 shows a skeleton and no controls while GET is pending", () => {
    setQuery("pending");
    const { container } = renderCard();
    expect(container.querySelector(".skeleton")).not.toBeNull();
    expect(screen.queryByRole("button", { name: GENERATE_OR_REGENERATE })).not.toBeInTheDocument();
    expect(screen.queryByText(key("emptyTitle"))).not.toBeInTheDocument();
  });

  it("AC-46 the never state shows the empty state and Generate posts exactly once", async () => {
    setQuery("data", state({ brief: null, latest_generation: null }));
    const spy = mockFetch({ [POST]: { status: 202, body: { generation_id: "g9", status: "queued" } } });
    renderCard();
    expect(screen.getByText(key("emptyTitle"))).toBeInTheDocument();
    expect(screen.getByText(key("emptyBody"))).toBeInTheDocument();
    expect(screen.queryByText(key("riskAreas"))).not.toBeInTheDocument();
    expect(screen.queryByText(key("reviewFocus"))).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: key("generate") }));
    await waitFor(() => expect(fetchCalls(spy).filter(([m]) => m === "POST")).toHaveLength(1));
    expect(fetchCalls(spy).find(([m]) => m === "POST")![1]).toBe(`/pulls/${PR_ID}/brief`);
  });

  it("AC-48 a queued generation without a brief shows a skeleton with a status text brief.generating", () => {
    setQuery("data", state({ brief: null, latest_generation: generation("queued") }));
    const { container } = renderCard();
    expect(container.querySelector(".skeleton")).not.toBeNull();
    const text = screen.getByText(key("generating"));
    expect(text.closest('[role="status"]')).not.toBeNull();
    expect(screen.queryByRole("button", { name: GENERATE_OR_REGENERATE })).not.toBeInTheDocument();
  });
});

describe("PrBriefCard: control precedence (AC-49)", () => {
  it("AC-49 row 1: GET pending shows no control and no banner", () => {
    setQuery("pending");
    const { container } = renderCard();
    expect(container.querySelector(".skeleton")).not.toBeNull();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("AC-49 row 2: GET failed shows brief.loadError with a Retry that refetches GET only", () => {
    setQuery("error");
    const spy = mockFetch({});
    renderCard();
    expect(screen.getByText(key("loadError"))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: GENERATE_OR_REGENERATE })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(h.refetch).toHaveBeenCalledTimes(1);
    expect(fetchCalls(spy).filter(([m]) => m === "POST")).toHaveLength(0);
  });

  it("AC-49 row 3: while the POST is in flight the control is disabled and a second click sends nothing", async () => {
    setQuery("data", state({ brief: null, latest_generation: null }));
    const fetchStub = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal("fetch", fetchStub);
    renderCard();
    const btn = screen.getByRole("button", { name: GENERATE_OR_REGENERATE });
    fireEvent.click(btn);
    await waitFor(() => expect(screen.getByRole("button", { name: GENERATE_OR_REGENERATE })).toBeDisabled());
    fireEvent.click(screen.getByRole("button", { name: GENERATE_OR_REGENERATE }));
    expect(fetchStub).toHaveBeenCalledTimes(1);
  });

  it.each(["queued", "running"] as const)(
    "AC-49 row 4: a %s generation with no brief shows no Generate or Regenerate control",
    (status) => {
      setQuery("data", state({ brief: null, latest_generation: generation(status) }));
      renderCard();
      expect(screen.getByText(key("generating"))).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: GENERATE_OR_REGENERATE })).not.toBeInTheDocument();
    },
  );

  it.each(["queued", "running"] as const)(
    "AC-49 row 5: a %s generation with a brief keeps the brief, shows brief.regenerating, disables Regenerate and hides stale and error banners",
    (status) => {
      setQuery(
        "data",
        state({ latest_generation: generation(status), stale: true, stale_reasons: ["head_changed", "inputs_changed"] }),
      );
      renderCard();
      expect(screen.getByText("Moves session handling into a new module.")).toBeInTheDocument();
      expect(screen.getByText(key("regenerating"))).toBeInTheDocument();
      expect(screen.getByRole("button", { name: key("regenerate") })).toBeDisabled();
      expect(screen.queryByText(key("stale.head_changed"))).not.toBeInTheDocument();
      expect(screen.queryByText(key("stale.inputs_changed"))).not.toBeInTheDocument();
    },
  );

  it("AC-49 row 6: never shows the enabled Generate CTA and no banner", () => {
    setQuery("data", state({ brief: null, latest_generation: null }));
    renderCard();
    expect(screen.getByRole("button", { name: key("generate") })).toBeEnabled();
    expect(screen.queryByText(/brief\.error\./)).not.toBeInTheDocument();
  });

  it("AC-49 row 7: failed without a brief shows ErrorState with brief.error.<code> and a Retry that posts", async () => {
    setQuery("data", state({ brief: null, latest_generation: generation("failed", "llm_timeout") }));
    const spy = mockFetch({ [POST]: { status: 202, body: { generation_id: "g2", status: "queued" } } });
    renderCard();
    expect(screen.getByText(key("error.llm_timeout"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    await waitFor(() => expect(fetchCalls(spy).filter(([m]) => m === "POST")).toHaveLength(1));
    expect(h.refetch).not.toHaveBeenCalled();
  });

  it("AC-49 row 8 (EC-52): failed with a brief shows the error banner above the previous brief and above the stale banner; Regenerate enabled", () => {
    setQuery(
      "data",
      state({ latest_generation: generation("failed", "llm_error"), stale: true, stale_reasons: ["inputs_changed"] }),
    );
    renderCard();
    const error = screen.getByText(key("error.llm_error"));
    const stale = screen.getByText(key("stale.inputs_changed"));
    const summary = screen.getByText("Moves session handling into a new module.");
    expect(before(error, stale)).toBe(true);
    expect(before(error, summary)).toBe(true);
    expect(screen.getByRole("button", { name: key("regenerate") })).toBeEnabled();
  });

  it("AC-49 row 9: stale without a failure shows the stale banner and an enabled Regenerate", () => {
    setQuery("data", state({ stale: true, stale_reasons: ["head_changed"] }));
    renderCard();
    expect(screen.getByText(key("stale.head_changed"))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: key("regenerate") })).toBeEnabled();
    expect(screen.queryByText(/brief\.error\./)).not.toBeInTheDocument();
  });

  it("AC-49 row 10: succeeded and fresh shows an enabled Regenerate and no banner", () => {
    renderCard();
    expect(screen.getByRole("button", { name: key("regenerate") })).toBeEnabled();
    expect(screen.queryByText(/brief\.stale\./)).not.toBeInTheDocument();
    expect(screen.queryByText(/brief\.error\./)).not.toBeInTheDocument();
    expect(screen.queryByText(key("regenerating"))).not.toBeInTheDocument();
  });
});

describe("PrBriefCard: verdict and provenance (AC-50, AC-51)", () => {
  it("AC-50 shows the verdict, score, findings count, blockers and agent name of the newest review of the current head, with provenance labels", () => {
    h.reviews = [
      review({ id: "old", agent_name: "OldBot", created_at: "2026-01-01T00:00:00Z", verdict: "approve", score: 11 }),
      review({ id: "new", agent_name: "SecurityBot", created_at: "2026-01-05T00:00:00Z" }),
    ];
    renderCard();
    expect(screen.getByText(/verdict\.requestChanges/)).toBeInTheDocument();
    expect(screen.getByText("72")).toBeInTheDocument();
    expect(screen.getByText(/verdict\.findingsCount.*"count":3/)).toBeInTheDocument();
    expect(screen.getByText(/verdict\.blockers.*"count":1/)).toBeInTheDocument();
    expect(screen.getAllByText(/SecurityBot/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/OldBot/)).not.toBeInTheDocument();
    expect(screen.getAllByText(key("provenance.review")).length).toBeGreaterThan(0);
    expect(screen.queryByText(key("noReviewForHead"))).not.toBeInTheDocument();
  });

  it("AC-50 uses brief.summary under the brief label and never shows the review's cost", () => {
    h.reviews = [review()];
    renderCard();
    expect(screen.getByText("Moves session handling into a new module.")).toBeInTheDocument();
    expect(screen.queryByText("The review summary text.")).not.toBeInTheDocument();
    expect(screen.getAllByText(key("provenance.brief")).length).toBeGreaterThan(0);
    expect(screen.queryByTitle(formatUsdExact(9.99))).not.toBeInTheDocument();
  });

  it("AC-50 (EC-53) falls back to the review summary, labelled as the review's, when brief.summary is null", () => {
    setQuery("data", state({ brief: brief({ summary: null }) }));
    h.reviews = [review()];
    renderCard();
    expect(screen.getByText("The review summary text.")).toBeInTheDocument();
    expect(screen.getAllByText(key("provenance.reviewSummary")).length).toBeGreaterThan(0);
  });

  it("AC-50 shows no verdict or score and the hint brief.noReviewForHead when the only review is of another head", () => {
    h.reviews = [review({ head_sha: "0000000aaaaaa" })];
    renderCard();
    expect(screen.queryByText(/verdict\.requestChanges/)).not.toBeInTheDocument();
    expect(screen.queryByText("72")).not.toBeInTheDocument();
    expect(screen.getByText(key("noReviewForHead"))).toBeInTheDocument();
  });

  it("AC-50 ignores summary-kind records and shows the hint when there is no review at all", () => {
    h.reviews = [review({ kind: "summary" })];
    renderCard();
    expect(screen.queryByText(/verdict\.requestChanges/)).not.toBeInTheDocument();
    expect(screen.getByText(key("noReviewForHead"))).toBeInTheDocument();
  });

  it("AC-51 shows the brief's cost and tokens under brief.provenance.briefCost, the model and the generation time", () => {
    renderCard();
    const cost = screen.getAllByTestId("run-cost");
    expect(cost).toHaveLength(1);
    expect(cost[0]).toHaveTextContent(formatUsd(0.0123));
    expect(cost[0]).toHaveTextContent(formatTokens(8200, 1300));
    expect(screen.getAllByText(key("provenance.briefCost")).length).toBeGreaterThan(0);
    expect(screen.getByText(/gpt-4o-mini/)).toBeInTheDocument();
    expect(screen.getByText(key("generatedAt"))).toBeInTheDocument();
  });

  it("AC-51 (EC-32) shows the actual fallback model that produced the brief", () => {
    setQuery("data", state({ brief: brief({ provider: "anthropic", model: "claude-fallback-1" }) }));
    renderCard();
    expect(screen.getByText(/claude-fallback-1/)).toBeInTheDocument();
  });
});

describe("PrBriefCard: stale, sources, failures", () => {
  it("AC-58 head_changed shows the banner with the brief's short SHA and an enabled Regenerate", () => {
    setQuery("data", state({ stale: true, stale_reasons: ["head_changed"] }));
    renderCard();
    expect(screen.getByText(key("stale.head_changed"))).toBeInTheDocument();
    expect(document.body).toHaveTextContent(OLD_HEAD.slice(0, 7));
    expect(screen.getByRole("button", { name: key("regenerate") })).toBeEnabled();
  });

  it("AC-58 inputs_changed shows its own banner", () => {
    setQuery("data", state({ stale: true, stale_reasons: ["inputs_changed"] }));
    renderCard();
    expect(screen.getByText(key("stale.inputs_changed"))).toBeInTheDocument();
    expect(screen.queryByText(key("stale.head_changed"))).not.toBeInTheDocument();
  });

  it("AC-58 shows no stale banner when stale is false", () => {
    renderCard();
    expect(screen.getByText("Moves session handling into a new module.")).toBeInTheDocument();
    expect(screen.queryByText(/brief\.stale\./)).not.toBeInTheDocument();
  });

  it("AC-59 lists each source with its i18n kind, status and reason", () => {
    setQuery(
      "data",
      state({
        brief: brief({
          sources: [
            { kind: "diff", status: "used", reason: null },
            { kind: "intent", status: "stale", reason: "intent_stale" },
            { kind: "blast_radius", status: "degraded", reason: "index_partial" },
            { kind: "findings", status: "skipped", reason: "no_review_for_head" },
          ],
        }),
      }),
    );
    renderCard();
    for (const k of ["source.diff", "source.intent", "source.blast_radius", "source.findings"]) {
      expect(screen.getAllByText(key(k)).length).toBeGreaterThan(0);
    }
    for (const k of ["sourceStatus.used", "sourceStatus.stale", "sourceStatus.degraded", "sourceStatus.skipped"]) {
      expect(screen.getAllByText(key(k)).length).toBeGreaterThan(0);
    }
    for (const k of ["sourceReason.intent_stale", "sourceReason.index_partial", "sourceReason.no_review_for_head"]) {
      expect(screen.getAllByText(key(k)).length).toBeGreaterThan(0);
    }
  });

  it("AC-59 a degraded brief (coverage.llm failed) shows brief.degraded and brief.error.<code>", () => {
    setQuery(
      "data",
      state({
        brief: brief({ coverage: coverage({ llm: "failed", error: "llm_timeout" }) }),
        latest_generation: generation("failed", "llm_timeout"),
      }),
    );
    renderCard();
    expect(screen.getByText(key("degraded"))).toBeInTheDocument();
    expect(screen.getAllByText(key("error.llm_timeout")).length).toBeGreaterThan(0);
  });

  it("AC-59 a healthy brief shows no degraded badge", () => {
    renderCard();
    expect(screen.getAllByText(key("source.diff")).length).toBeGreaterThan(0);
    expect(screen.queryByText(key("degraded"))).not.toBeInTheDocument();
  });

  it("AC-60 a failed regeneration over a brief shows the error banner above the previous brief, which stays visible", () => {
    setQuery("data", state({ latest_generation: generation("failed", "llm_error") }));
    renderCard();
    const banner = screen.getByText(key("error.llm_error"));
    const summary = screen.getByText("Moves session handling into a new module.");
    expect(before(banner, summary)).toBe(true);
  });

  it("AC-60 no_llm_key links to Settings -> API Keys", () => {
    setQuery("data", state({ brief: null, latest_generation: generation("failed", "no_llm_key") }));
    renderCard();
    expect(screen.getByText(key("error.no_llm_key"))).toBeInTheDocument();
    const link = screen.getAllByRole("link").find((a) => a.getAttribute("href") === "/settings/api-keys");
    expect(link).toBeDefined();
  });

  it("AC-61 a GET failure shows brief.loadError with Retry and no brief content", () => {
    setQuery("error");
    renderCard();
    expect(screen.getByText(key("loadError"))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /retry/i })).toBeEnabled();
    expect(screen.queryByText("Moves session handling into a new module.")).not.toBeInTheDocument();
  });
});

describe("PrBriefCard: POST errors (AC-62)", () => {
  it.each([
    [429, "rate_limited"],
    [503, "enqueue_failed"],
  ])("AC-62 a %i response calls notify.error with brief.error.%s and re-enables the button", async (status, code) => {
    setQuery("data", state({ brief: null, latest_generation: null }));
    const errorSpy = vi.spyOn(notify, "error").mockImplementation(() => {});
    mockFetch({ [POST]: () => ({ status, body: { error: { code: "x", message: "server said no" } } }) });
    renderCard();

    fireEvent.click(screen.getByRole("button", { name: GENERATE_OR_REGENERATE }));
    await waitFor(() => expect(errorSpy).toHaveBeenCalledTimes(1));
    expect(String(errorSpy.mock.calls[0]![0])).toMatch(key(`error.${code}`));
    await waitFor(() => expect(screen.getByRole("button", { name: GENERATE_OR_REGENERATE })).toBeEnabled());
  });
});

describe("PrBriefCard: plain text and sources tooltip (AC-63, AC-67)", () => {
  it("AC-63 renders the summary as literal text, never as HTML or Markdown", () => {
    setQuery("data", state({ brief: brief({ summary: "<img src=x onerror=alert(1)> and **bold**" }) }));
    const { container } = renderCard();
    expect(screen.getByText("<img src=x onerror=alert(1)> and **bold**")).toBeInTheDocument();
    expect(container.querySelector("img, strong, b")).toBeNull();
  });

  it("AC-67 shows a tooltip with the estimated input tokens and the shed counts when anything was shed", () => {
    setQuery(
      "data",
      state({
        brief: brief({
          coverage: coverage({
            input_tokens_estimated: 7777,
            shed: { project_context: 0, description: 1, issues: 0, callers: 13, symbols: 0, files: 0, hunks: 0, findings: 0 },
          }),
        }),
      }),
    );
    const { container } = renderCard();
    const tip = [...container.querySelectorAll("[title], [aria-label], [role='tooltip']")].find((el) =>
      /shedTooltip/.test(`${el.getAttribute("title") ?? ""}${el.getAttribute("aria-label") ?? ""}${el.textContent ?? ""}`),
    );
    expect(tip).toBeDefined();
    const text = `${tip!.getAttribute("title") ?? ""}${tip!.getAttribute("aria-label") ?? ""}${tip!.textContent ?? ""}`;
    expect(text).toContain("7777");
    expect(text).toContain("13");
  });

  it("AC-67 shows no shed tooltip when nothing was shed", () => {
    const { container } = renderCard();
    expect(screen.getAllByText(key("source.diff")).length).toBeGreaterThan(0);
    expect(container.innerHTML).not.toMatch(/shedTooltip/);
  });
});
