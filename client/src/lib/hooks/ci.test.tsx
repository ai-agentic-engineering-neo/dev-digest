import { describe, it, expect, vi } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useCiRuns, useDownloadCiZip } from "./ci";

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe("CI hooks", () => {
  it("useDownloadCiZip posts the edits and resolves the zip as a Blob", async () => {
    const fetchMock = vi.fn(async () => new Response(new Blob(["zip"]), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useDownloadCiZip("ag1"), { wrapper });
    const body = { repo: "o/r", files: [{ path: ".github/workflows/devdigest.yml", contents: "edited" }] };

    let blob: Blob | undefined;
    await act(async () => {
      blob = await result.current.mutateAsync(body);
    });

    expect(blob).toBeInstanceOf(Blob);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(new URL(url).pathname).toBe("/agents/ag1/export-ci/zip");
    expect(JSON.parse(String(init.body))).toEqual(body);
  });

  it("useCiRuns sends only the filters that are set", async () => {
    const fetchMock = vi.fn(async () => Response.json({ runs: [], truncated: false }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useCiRuns({ period_days: 30, agent_id: "ag1", repo: undefined }), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const url = new URL((fetchMock.mock.calls as unknown as [string][])[0]![0]);
    expect(url.pathname).toBe("/ci/runs");
    expect(url.search).toBe("?period_days=30&agent_id=ag1");
  });
});
