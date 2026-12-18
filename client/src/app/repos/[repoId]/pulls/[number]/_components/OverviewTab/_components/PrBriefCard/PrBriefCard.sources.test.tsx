import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PrBriefState, PrRiskBrief } from "@devdigest/shared";
import { PrBriefCard } from "./PrBriefCard";

vi.mock("next-intl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl")>();
  const make = (ns?: string) => {
    const t = (key: string) => `${ns ? `${ns}.` : ""}${key}`;
    return Object.assign(t, { rich: t, raw: t, has: () => true });
  };
  return { ...actual, useTranslations: make };
});

const h = vi.hoisted(() => ({ data: undefined as unknown }));
vi.mock("@/lib/hooks/brief", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/hooks/brief")>();
  return { ...actual, usePrBrief: () => ({ data: h.data, isLoading: false, isPending: false, isError: false, isSuccess: true, refetch: vi.fn() }) };
});
vi.mock("@/lib/hooks/reviews", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/hooks/reviews")>();
  return { ...actual, usePrReviews: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }) };
});

const HEAD = "abcdef1234567";
const cov = (llm: "ok" | "failed") =>
  ({
    llm,
    error: llm === "failed" ? "llm_error" : null,
    input_tokens_estimated: 1,
    shed: { project_context: 0, description: 0, issues: 0, callers: 0, symbols: 0, files: 0, hunks: 0, findings: 0 },
    dropped: { risks: 0, focus: 0, text: 0, paths: 0 },
    adjusted: { severity: 0 },
    trimmed: { refs: 0, explanations: 0, reasons: 0, focus: 0, risks: 0 },
    files_without_patch: 0,
    redactions: { input: {}, output: {} },
  }) as PrRiskBrief["coverage"];

function show(llm: "ok" | "failed", sources: PrRiskBrief["sources"]) {
  h.data = {
    brief: {
      schema_version: 1, head_sha: HEAD, files_head_sha: HEAD, summary: "s", risks: [], review_focus: [], sources,
      coverage: cov(llm), generated_at: new Date().toISOString(), provider: "openrouter", model: "m",
      tokens_in: 1, tokens_out: 1, cost_usd: 0.001,
    },
    latest_generation: { generation_id: "g", status: llm === "ok" ? "succeeded" : "failed", error: llm === "ok" ? null : "llm_error", requested_at: "x", started_at: null, finished_at: null },
    stale: false, stale_reasons: [], pr_head_sha: HEAD,
  } satisfies PrBriefState;
  const qc = new QueryClient();
  render(
    <QueryClientProvider client={qc}>
      <PrBriefCard prId="p" prHeadSha={HEAD} repoFullName="a/b" onNavigateRef={vi.fn() as never} />
    </QueryClientProvider>,
  );
}

afterEach(cleanup);

describe("PrBriefCard: source availability is independent of the LLM outcome", () => {
  it("LLM failed but every source used → degraded banner only, no 'sources unavailable'", () => {
    show("failed", [{ kind: "diff", status: "used", reason: null }]);
    expect(screen.getByText(/brief\.degraded$/)).toBeTruthy();
    expect(screen.queryByText(/brief\.sourcesUnavailable$/)).toBeNull();
  });

  it("LLM ok but a source missing/skipped → 'sources unavailable', no degraded banner", () => {
    show("ok", [
      { kind: "diff", status: "used", reason: null },
      { kind: "intent", status: "missing", reason: "intent_missing" },
    ]);
    expect(screen.getByText(/brief\.sourcesUnavailable$/)).toBeTruthy();
    expect(screen.queryByText(/brief\.degraded$/)).toBeNull();
  });

  it("LLM ok and sources used/truncated → neither banner", () => {
    show("ok", [
      { kind: "diff", status: "used", reason: null },
      { kind: "blast_radius", status: "truncated", reason: null },
    ]);
    expect(screen.queryByText(/brief\.sourcesUnavailable$/)).toBeNull();
    expect(screen.queryByText(/brief\.degraded$/)).toBeNull();
  });
});
