import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen as rtlScreen, cleanup, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { BriefFileRef, BriefRisk, PrBriefState, PrIntentRecord, PrRiskBrief } from "@devdigest/shared";
import { OverviewTab } from "./OverviewTab";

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
  brief: {} as Record<string, unknown>,
  intent: null as unknown,
  refetch: vi.fn(),
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: h.push, replace: vi.fn() }),
  useParams: () => ({ repoId: "r1", number: "482" }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/repos/r1/pulls/482",
}));
vi.mock("@/lib/hooks/brief", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/hooks/brief")>();
  return {
    ...actual,
    usePrBrief: () => h.brief,
    useGeneratePrBrief: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false, isError: false }),
  };
});
vi.mock("@/lib/hooks/reviews", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/hooks/reviews")>();
  return { ...actual, usePrReviews: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }) };
});
vi.mock("@/lib/hooks/intent", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/hooks/intent")>();
  return {
    ...actual,
    usePrIntent: () => ({ data: { intent: h.intent }, isLoading: false, isError: false, refetch: vi.fn() }),
    useRegenerateIntent: () => ({ mutate: vi.fn(), isPending: false }),
  };
});
// The blast radius card has its own tests and data hooks; a marker is enough to prove placement.
vi.mock("./_components/BlastRadiusCard", () => ({ BlastRadiusCard: () => <div>blast-card-marker</div> }));

const key = (k: string) => new RegExp(`brief\\.${k.replace(/\./g, "\\.")}(?![\\w.])`);

const HEAD = "abcdef1234567";
const CHIP = "Chip-label-payments-flow";

const ref = (over: Partial<BriefFileRef> = {}): BriefFileRef => ({
  path: "src/auth/login.ts",
  start_line: 12,
  end_line: 20,
  location: "diff",
  sha: HEAD,
  ...over,
});

const risk = (over: Partial<BriefRisk> = {}): BriefRisk => ({
  title: "Session fixation risk title",
  severity: "high",
  kind: "auth",
  basis: "finding",
  explanation: null,
  refs: [ref()],
  evidence: [],
  ...over,
});

const brief = (over: Partial<PrRiskBrief> = {}): PrRiskBrief => ({
  schema_version: 1,
  head_sha: HEAD,
  files_head_sha: HEAD,
  summary: "Brief summary text",
  risks: [risk()],
  review_focus: [{ ref: ref({ path: "src/focus/item.ts" }), reason: "Focus reason text", basis: "model" }],
  sources: [{ kind: "diff", status: "used", reason: null }],
  coverage: {
    llm: "ok",
    error: null,
    input_tokens_estimated: 100,
    shed: { project_context: 0, description: 0, issues: 0, callers: 0, symbols: 0, files: 0, hunks: 0, findings: 0 },
    dropped: { risks: 0, focus: 0, text: 0, paths: 0 },
    adjusted: { severity: 0 },
    trimmed: { refs: 0, explanations: 0, reasons: 0, focus: 0, risks: 0 },
    files_without_patch: 0,
    redactions: { input: {}, output: {} },
  },
  generated_at: "2026-01-01T00:00:00Z",
  provider: "openai",
  model: "gpt-test",
  tokens_in: 10,
  tokens_out: 5,
  cost_usd: 0.01,
  ...over,
});

function setBrief(kind: "data" | "error" | "pending", data?: Partial<PrBriefState>) {
  const full: PrBriefState = {
    brief: brief(),
    latest_generation: {
      generation_id: "g1",
      status: "succeeded",
      error: null,
      requested_at: "2026-01-01T00:00:00Z",
      started_at: null,
      finished_at: null,
    },
    stale: false,
    stale_reasons: [],
    pr_head_sha: HEAD,
    ...data,
  };
  h.brief = {
    data: kind === "data" ? full : undefined,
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

function setIntent() {
  h.intent = {
    pr_id: "p1",
    intent: "Intent summary",
    in_scope: ["in scope item"],
    out_of_scope: [],
    head_sha: HEAD,
    stale: false,
    risk_areas: [{ kind: "auth", label: CHIP }],
    evidence_level: "high",
    model_confidence: 0.9,
    confidence: 0.9,
    sources: [],
    provider: null,
    model: null,
    cost_usd: null,
    generated_at: null,
  } as unknown as PrIntentRecord;
}

// `prHeadSha` is added to OverviewTab's props by T22; spread keeps this file typechecking against the Wave-0 shape too.
const tabProps = {
  prId: "9b1e8f52-3c4d-4a6e-8f10-2d3c4b5a6e7f",
  prBody: "Body of the pull request",
  repoId: "r1",
  number: 482,
  repoFullName: "acme/payments-api",
  prHeadSha: HEAD,
};

function renderTab() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <OverviewTab {...tabProps} />
    </QueryClientProvider>,
  );
}

const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

beforeEach(() => {
  h.refetch.mockReset();
  h.push.mockReset();
  setBrief("data");
  setIntent();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("OverviewTab with a brief", () => {
  it("AC-45 renders PR Brief, then Intent + Risk areas, then Blast Radius, then Review focus, then Description", () => {
    renderTab();
    const brief = screen.getByText(key("title"));
    const intent = screen.getByText(/prReview\.overview\.intent\.title/);
    const risks = screen.getByText(key("riskAreas"));
    const blast = screen.getByText("blast-card-marker");
    const focus = screen.getByText(key("reviewFocus"));
    const description = screen.getByText("Description");
    const order = [brief, intent, risks, blast, focus, description];
    for (let i = 0; i < order.length - 1; i++) expect(before(order[i]!, order[i + 1]!)).toBe(true);
  });

  it("AC-45 an in-diff ref click pushes the deep-link URL with router.push", () => {
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: /src\/focus\/item\.ts:12-20/ }));
    expect(h.push).toHaveBeenCalledTimes(1);
    expect(String(h.push.mock.calls[0]![0])).toMatch(new RegExp(`\\?tab=diff&file=src%2Ffocus%2Fitem\\.ts&line=12&sha=${HEAD}$`));
  });

  it("AC-52 shows brief risks in the Intent column and hides IntentCard's own risk chips while the brief has at least one risk", () => {
    renderTab();
    expect(screen.getByText("Session fixation risk title")).toBeInTheDocument();
    expect(screen.getByText("Intent summary")).toBeInTheDocument();
    expect(screen.queryByText(CHIP)).not.toBeInTheDocument();
  });

  it("AC-52 (EC-51) with a brief but zero risks shows brief.noRisks and keeps IntentCard's chips", () => {
    setBrief("data", { brief: brief({ risks: [] }) });
    renderTab();
    expect(screen.getByText(key("noRisks"))).toBeInTheDocument();
    expect(screen.getByText(CHIP)).toBeInTheDocument();
  });

  it("AC-52 without a brief IntentCard is unchanged: chips shown, no Risk areas block, no Review focus block", () => {
    setBrief("data", { brief: null, latest_generation: null });
    renderTab();
    expect(screen.getByText(key("emptyTitle"))).toBeInTheDocument();
    expect(screen.getByText(CHIP)).toBeInTheDocument();
    expect(screen.queryByText(key("riskAreas"))).not.toBeInTheDocument();
    expect(screen.queryByText(key("reviewFocus"))).not.toBeInTheDocument();
  });
});

describe("OverviewTab when the brief fails to load", () => {
  it("AC-61 shows brief.loadError with Retry while Intent, Blast Radius and Description stay rendered", () => {
    setBrief("error");
    renderTab();
    expect(screen.getByText(key("loadError"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(h.refetch).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Intent summary")).toBeInTheDocument();
    expect(screen.getByText("blast-card-marker")).toBeInTheDocument();
    expect(screen.getByText("Description")).toBeInTheDocument();
    expect(screen.queryByText(key("riskAreas"))).not.toBeInTheDocument();
  });
});

describe("OverviewTab accessibility and data access", () => {
  it("AC-64 every brief control is a native button or link with an accessible name", () => {
    renderTab();
    const controls = [...screen.getAllByRole("button"), ...screen.queryAllByRole("link")];
    expect(controls.length).toBeGreaterThan(2);
    for (const el of controls) {
      expect(["BUTTON", "A"]).toContain(el.tagName);
      const name = (el.textContent ?? "").trim() || el.getAttribute("aria-label") || el.getAttribute("title");
      expect(name).toBeTruthy();
    }
    expect(screen.getByRole("button", { name: key("regenerate") })).toBeInTheDocument();
  });

  it("AC-64 the brief components make no fetch call (data only through the hooks)", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    renderTab();
    expect(screen.getByText(key("title"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /src\/focus\/item\.ts:12-20/ }));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("AC-64 brief strings come from the prReview.overview.brief namespace", () => {
    renderTab();
    expect(screen.getByText(/prReview\.overview\.brief\.title/)).toBeInTheDocument();
    expect(screen.getByText(/prReview\.overview\.brief\.riskAreas/)).toBeInTheDocument();
    expect(screen.getByText(/prReview\.overview\.brief\.reviewFocus/)).toBeInTheDocument();
  });
});
