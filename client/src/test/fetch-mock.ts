/* Test-only fetch stub: route "METHOD /path" to a handler, record every call.
   Lets component tests run the real data hooks (lib/hooks/*) without an API. */
import { vi } from "vitest";

export interface FetchCall {
  method: string;
  path: string;
  body: unknown;
}

export type RouteResult = { status?: number; body?: unknown } | Promise<{ status?: number; body?: unknown }>;
export type RouteHandler = (body: unknown, call: FetchCall) => RouteResult;

/** Install a fetch stub. Keys are "GET /skills", "POST /agents/a1/skills", …; unmatched → 404. */
export function mockFetch(routes: Record<string, RouteHandler>) {
  const calls: FetchCall[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = (init?.method ?? "GET").toUpperCase();
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
    const call = { method, path: url.pathname, body };
    calls.push(call);
    const handler = routes[`${method} ${url.pathname}`];
    const res = handler ? await handler(body, call) : { status: 404, body: { error: { message: "not found" } } };
    return new Response(JSON.stringify(res.body ?? null), {
      status: res.status ?? 200,
      headers: { "content-type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fn);
  return {
    calls,
    /** Calls other than GETs: the writes a test usually asserts on. */
    writes: () => calls.filter((c) => c.method !== "GET"),
  };
}
