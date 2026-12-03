/* Test harness for the Blast radius block: a routed fetch mock (the boundary), a
   QueryClient without retries, and an intl provider with every namespace the tree
   reads (blast, brief, common). Fixtures follow BlastRadiusResponse / PriorPrsResponse. */
import React from "react";
import { vi } from "vitest";
import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { BlastRadiusResponse, PriorPrsResponse } from "@devdigest/shared";
import blast from "../../messages/en/blast.json";
import brief from "../../messages/en/brief.json";
import common from "../../messages/en/common.json";

export interface Reply {
  status?: number;
  body?: unknown;
}
export type Routes = Record<string, Reply | ((body: unknown) => Reply)>;

/** Replace global fetch with a route table keyed `"GET /path"`; unknown routes answer 404. */
export function mockApi(routes: Routes) {
  const calls: { method: string; path: string }[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const path = url.pathname;
    calls.push({ method, path });
    const h = routes[`${method} ${path}`];
    const reply: Reply = h
      ? typeof h === "function"
        ? h(init?.body ? JSON.parse(String(init.body)) : undefined)
        : h
      : { status: 404, body: { error: { code: "not_found", message: "no route" } } };
    return new Response(JSON.stringify(reply.body ?? null), {
      status: reply.status ?? 200,
      headers: { "content-type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  return { calls, count: (method: string, path: string) => calls.filter((c) => c.method === method && c.path === path).length };
}

export function renderWithProviders(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={{ blast, brief, common }}>
        {ui}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

export const caller = (name: string, file: string, line: number, depth = 1, via = "charge") => ({
  name,
  file,
  line,
  depth,
  via,
});

export function blastFixture(over: Partial<BlastRadiusResponse> = {}): BlastRadiusResponse {
  return {
    changed_symbols: [
      { name: "charge", file: "src/pay.ts", kind: "function" },
      { name: "refund", file: "src/pay.ts", kind: "function" },
    ],
    downstream: [
      {
        symbol: "charge",
        rank: 0.9,
        callers: [caller("checkout", "src/checkout.ts", 10), caller("route", "src/routes.ts", 33, 2, "checkout")],
        endpoints_affected: ["POST /pay"],
        crons_affected: ["0 3 * * *"],
      },
    ],
    summary: "s",
    stats: { symbols: 2, callers: 2, indirect_callers: 1, endpoints: 1, crons: 1 },
    degraded: false,
    reason: null,
    ref: "abc123def",
    max_callers_per_symbol: 20,
    max_depth: 2,
    facts_by_file: { "src/routes.ts": { endpoints: ["POST /pay"], crons: ["0 3 * * *"] } },
    ...over,
  };
}

export const emptyHistory: PriorPrsResponse = { history: [] };
