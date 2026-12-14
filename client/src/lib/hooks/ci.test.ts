import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { useCiInstall, useCiPreview, useCiRefresh, useCiRuns, useCiUpdate, runsQueryString } from "./ci";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

function wrapper(qc: QueryClient) {
  return ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);
}

const BASE = "http://localhost:3001";
const urlOf = (m: ReturnType<typeof vi.fn>) => (m.mock.calls[0] as unknown as [string])[0];

describe("ci hooks", () => {
  it("builds a querystring of only the set filters", () => {
    // nothing set, page 1 → no querystring
    expect(runsQueryString({ page: 1 })).toBe("");
    // set filters and page > 1 are serialised
    expect(runsQueryString({ repo: "a/b", status: "failed", page: 2 })).toBe("?repo=a%2Fb&status=failed&page=2");
  });

  it("posts the preview body to the agent preview endpoint", async () => {
    const fetchMock = vi.fn(() => json({ files: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useCiPreview(), { wrapper: wrapper(new QueryClient()) });
    result.current.mutate({ agentId: "ag1", body: { repo: "a/b", triggers: ["opened"] } });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    // URL and JSON body
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${BASE}/agents/ag1/export-ci/preview`);
    expect(JSON.parse(init.body as string)).toEqual({ repo: "a/b", triggers: ["opened"] });
  });

  it("invalidates the overview and the runs list after an install", async () => {
    vi.stubGlobal("fetch", vi.fn(() => json({ installation: {}, files: [], pr_url: null })));
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, "invalidateQueries");
    const { result } = renderHook(() => useCiInstall(), { wrapper: wrapper(qc) });
    result.current.mutate({ agentId: "ag1", body: { repo: "a/b", triggers: ["opened"], action: "files" } });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    // the per-agent overview and every runs query are refreshed
    expect(spy).toHaveBeenCalledWith({ queryKey: ["ci", "ag1"] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ["ci-runs"] });
  });

  it("posts the update without a body and invalidates the overview", async () => {
    const fetchMock = vi.fn(() => json({ results: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, "invalidateQueries");
    const { result } = renderHook(() => useCiUpdate(), { wrapper: wrapper(qc) });
    result.current.mutate("ag1");
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    // endpoint and invalidation
    expect(urlOf(fetchMock)).toBe(`${BASE}/agents/ag1/ci/update`);
    expect(spy).toHaveBeenCalledWith({ queryKey: ["ci", "ag1"] });
  });

  it("refresh posts to /ci/runs/refresh and invalidates runs and overviews", async () => {
    const fetchMock = vi.fn(() => json({ ingested: 0, updated: 0, errors: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, "invalidateQueries");
    const { result } = renderHook(() => useCiRefresh(), { wrapper: wrapper(qc) });
    result.current.mutate();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    // endpoint and both invalidations
    expect(urlOf(fetchMock)).toBe(`${BASE}/ci/runs/refresh`);
    expect(spy).toHaveBeenCalledWith({ queryKey: ["ci-runs"] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ["ci"] });
  });

  it("does not retry an HTTP error on the runs list", async () => {
    const fetchMock = vi.fn(() => json({ error: { code: "x", message: "boom" } }, 500));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useCiRuns({ repo: "a/b" }), { wrapper: wrapper(new QueryClient()) });
    await waitFor(() => expect(result.current.isError).toBe(true));
    // one request only, with the filter in the URL
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(urlOf(fetchMock)).toBe(`${BASE}/ci/runs?repo=a%2Fb`);
  });
});
