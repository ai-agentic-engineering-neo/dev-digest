/* conventions.ts hooks — query key, optimistic update/rollback on
   useUpdateConvention, and success behaviour of useExtractConventions. */
import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ConventionsList } from "@devdigest/shared";
import {
  useConventions,
  useExtractConventions,
  useUpdateConvention,
  useBulkUpdateConventions,
} from "./conventions";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function makeWrapper() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return { qc, wrapper };
}

function jsonResponse(body: unknown, ok = true, status = 200) {
  return {
    ok,
    status,
    json: async () => body,
  } as Response;
}

const scan: ConventionsList["scan"] = {
  id: "scan-1",
  sample_file_count: 12,
  source_sha: "abc123",
  model: "gpt-test",
  created_at: "2026-11-28T00:00:00.000Z",
};

function candidate(overrides: Partial<ConventionsList["candidates"][number]> = {}) {
  return {
    id: "c1",
    rule: "Use kebab-case for file names",
    category: "naming" as const,
    evidence_path: "src/foo.ts",
    evidence_start_line: 1,
    evidence_end_line: 3,
    evidence_snippet: "const x = 1;",
    confidence: 0.9,
    status: "pending" as const,
    ...overrides,
  };
}

describe("useConventions", () => {
  it("fetches with the ['conventions', repoId] key and is disabled without a repoId", async () => {
    const list: ConventionsList = { scan, candidates: [candidate()] };
    const fetchSpy = vi.fn().mockResolvedValue(jsonResponse(list));
    vi.stubGlobal("fetch", fetchSpy);
    const { wrapper } = makeWrapper();

    const { result, rerender } = renderHook(
      ({ repoId }: { repoId: string | null }) => useConventions(repoId),
      {
        wrapper,
        initialProps: { repoId: null as string | null },
      },
    );
    expect(result.current.fetchStatus).toBe("idle");
    expect(fetchSpy).not.toHaveBeenCalled();

    rerender({ repoId: "repo-1" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(list);
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining("/repos/repo-1/conventions"),
      expect.anything(),
    );
  });
});

describe("useExtractConventions", () => {
  it("POSTs to the extract route and seeds the cache with the result directly", async () => {
    const result: ConventionsList = { scan, candidates: [candidate({ id: "new-1" })] };
    const fetchSpy = vi.fn().mockResolvedValue(jsonResponse(result));
    vi.stubGlobal("fetch", fetchSpy);
    const { qc, wrapper } = makeWrapper();

    const { result: hookResult } = renderHook(() => useExtractConventions("repo-1"), { wrapper });
    await act(async () => {
      await hookResult.current.mutateAsync();
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining("/repos/repo-1/conventions/extract"),
      expect.objectContaining({ method: "POST" }),
    );
    expect(qc.getQueryData(["conventions", "repo-1"])).toEqual(result);
  });
});

describe("useUpdateConvention", () => {
  it("applies the patch optimistically and rolls back on error", async () => {
    const { qc, wrapper } = makeWrapper();
    const initial: ConventionsList = { scan, candidates: [candidate({ status: "pending" })] };
    qc.setQueryData(["conventions", "repo-1"], initial);

    const fetchSpy = vi.fn().mockResolvedValue(jsonResponse({}, false, 500));
    vi.stubGlobal("fetch", fetchSpy);

    const { result } = renderHook(() => useUpdateConvention("repo-1"), { wrapper });

    // onMutate applies the patch optimistically before the (mocked) network
    // round-trip settles — observed via a snapshot taken inside onMutate,
    // since the error can resolve before the next render in a fast mock.
    const seenDuringMutate: (string | undefined)[] = [];
    const unsubscribe = qc.getQueryCache().subscribe((event) => {
      if (event.type === "updated") {
        const data = qc.getQueryData<ConventionsList>(["conventions", "repo-1"]);
        seenDuringMutate.push(data?.candidates[0]?.status);
      }
    });

    await act(async () => {
      await result.current
        .mutateAsync({ conventionId: "c1", patch: { status: "accepted" } })
        .catch(() => {});
    });
    unsubscribe();

    expect(seenDuringMutate).toContain("accepted");
    await waitFor(() => expect(result.current.isError).toBe(true));

    // Rolled back to the pending snapshot after the error.
    const rolledBack = qc.getQueryData<ConventionsList>(["conventions", "repo-1"]);
    expect(rolledBack?.candidates[0]?.status).toBe("pending");
  });

  it("commits the patch on success and PATCHes the single-candidate route", async () => {
    const { qc, wrapper } = makeWrapper();
    const initial: ConventionsList = { scan, candidates: [candidate({ status: "pending" })] };
    qc.setQueryData(["conventions", "repo-1"], initial);

    const fetchSpy = vi.fn().mockResolvedValue(jsonResponse(candidate({ status: "accepted" })));
    vi.stubGlobal("fetch", fetchSpy);

    const { result } = renderHook(() => useUpdateConvention("repo-1"), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ conventionId: "c1", patch: { status: "accepted" } });
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining("/repos/repo-1/conventions/c1"),
      expect.objectContaining({ method: "PATCH" }),
    );
    const cached = qc.getQueryData<ConventionsList>(["conventions", "repo-1"]);
    expect(cached?.candidates[0]?.status).toBe("accepted");
  });

  it("reconciles the cache with the server's response, not the client's optimistic value", async () => {
    // The server trims/normalizes `rule` (UpdateConventionBody: z.string().trim()).
    // The optimistic write in onMutate merges the raw, untrimmed input; the
    // committed cache state must end up with the server's normalized value,
    // not the client-constructed optimistic one.
    const { qc, wrapper } = makeWrapper();
    const initial: ConventionsList = { scan, candidates: [candidate({ rule: "old rule" })] };
    qc.setQueryData(["conventions", "repo-1"], initial);

    const serverRule = "Use kebab-case for files"; // trimmed/normalized by the server
    const fetchSpy = vi
      .fn()
      .mockResolvedValue(jsonResponse(candidate({ rule: serverRule, status: "pending" })));
    vi.stubGlobal("fetch", fetchSpy);

    const { result } = renderHook(() => useUpdateConvention("repo-1"), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({
        conventionId: "c1",
        patch: { rule: "  Use kebab-case for files  " }, // raw, unnormalized input
      });
    });

    const cached = qc.getQueryData<ConventionsList>(["conventions", "repo-1"]);
    // Would be "  Use kebab-case for files  " (the raw optimistic value) if
    // onSuccess didn't reconcile with the server's actual response.
    expect(cached?.candidates[0]?.rule).toBe(serverRule);
  });
});

describe("useBulkUpdateConventions", () => {
  it("PATCHes the bulk route and settles the cache with the returned list", async () => {
    const { qc, wrapper } = makeWrapper();
    const initial: ConventionsList = {
      scan,
      candidates: [candidate({ id: "c1", status: "accepted" }), candidate({ id: "c2", status: "accepted" })],
    };
    qc.setQueryData(["conventions", "repo-1"], initial);

    const settled: ConventionsList = {
      scan,
      candidates: [candidate({ id: "c1", status: "pending" }), candidate({ id: "c2", status: "pending" })],
    };
    const fetchSpy = vi.fn().mockResolvedValue(jsonResponse(settled));
    vi.stubGlobal("fetch", fetchSpy);

    const { result } = renderHook(() => useBulkUpdateConventions("repo-1"), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ ids: ["c1", "c2"], status: "pending" });
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining("/repos/repo-1/conventions"),
      expect.objectContaining({ method: "PATCH" }),
    );
    expect(qc.getQueryData(["conventions", "repo-1"])).toEqual(settled);
  });
});
