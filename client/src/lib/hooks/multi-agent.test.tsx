import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AgentColumn, MultiAgentRun } from "@devdigest/shared";
import { ApiErrorReply, mockApi } from "@/test/render";
import { useAgentEstimates, useLaunchMultiAgentRun, useLatestMultiAgentRun, useMultiAgentRun } from "./multi-agent";
import { useFindingAction } from "./reviews";
import { queryKeys } from "./query-keys";

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return { qc, invalidate, wrapper };
}

function run(status: AgentColumn["status"]): MultiAgentRun {
  return {
    id: "m1",
    pr_id: "pr1",
    pr_number: 7,
    pr_title: "t",
    ran_at: "2026-12-20T00:00:00Z",
    agent_count: 1,
    total_duration_ms: null,
    total_cost_usd: null,
    columns: [
      {
        run_id: "r1",
        agent_id: "a1",
        agent_name: "Sec",
        provider: null,
        model: null,
        status,
        error: null,
        verdict: null,
        score: null,
        summary: null,
        duration_ms: null,
        cost_usd: null,
        findings: [],
      },
    ],
    groups: [],
  };
}

afterEach(() => vi.useRealTimers());

describe("multi-agent hooks", () => {
  it("launch posts the ids, refreshes the PR's runs and the latest read", async () => {
    const calls = mockApi(() => ({ multi_agent_run_id: "m1", runs: [] }));
    const { invalidate, wrapper } = setup();
    const { result } = renderHook(() => useLaunchMultiAgentRun(), { wrapper });

    await act(() => result.current.mutateAsync({ prId: "pr1", agentIds: ["a1", "a2"] }));

    expect(calls[0]).toEqual({ method: "POST", path: "/pulls/pr1/multi-agent-runs", body: { agent_ids: ["a1", "a2"] } });
    const keys = invalidate.mock.calls.map(([f]) => f?.queryKey);
    expect(keys).toEqual(
      expect.arrayContaining([queryKeys.prRuns("pr1"), queryKeys.prActiveRuns("pr1"), queryKeys.multiAgentLatest("pr1")]),
    );
  });

  it("latest maps a 404 to null", async () => {
    mockApi(() => new ApiErrorReply(404, { error: { code: "not_found", message: "none" } }));
    const { wrapper } = setup();
    const { result } = renderHook(() => useLatestMultiAgentRun("pr1"), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
  });

  it("estimates send the sorted ids as a comma list", async () => {
    const calls = mockApi(() => []);
    const { wrapper } = setup();
    const { result } = renderHook(() => useAgentEstimates("pr1", ["b", "a"]), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(calls[0]?.path).toBe("/agents/estimates");
    const url = new URL((vi.mocked(globalThis.fetch).mock.calls[0] as unknown[])[0] as string);
    expect(url.searchParams.get("pr_id")).toBe("pr1");
    expect(url.searchParams.get("agent_ids")).toBe("a,b");
  });

  it("polls the multi-run while a column runs and stops when none does", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let status: AgentColumn["status"] = "running";
    const calls = mockApi(() => run(status));
    const { wrapper } = setup();
    const { result } = renderHook(() => useMultiAgentRun("m1"), { wrapper });
    await waitFor(() => expect(result.current.data?.columns[0]?.status).toBe("running"));

    status = "done";
    await act(() => vi.advanceTimersByTimeAsync(4100));
    await waitFor(() => expect(result.current.data?.columns[0]?.status).toBe("done"));
    const after = calls.length;
    await act(() => vi.advanceTimersByTimeAsync(9000));
    expect(calls.length).toBe(after);
  });

  it("a finding action invalidates every multi-run read", async () => {
    mockApi(() => ({}));
    const { invalidate, wrapper } = setup();
    const { result } = renderHook(() => useFindingAction(), { wrapper });
    await act(() => result.current.mutateAsync({ findingId: "f1", action: "accept", prId: "pr1" }));
    const keys = invalidate.mock.calls.map(([f]) => f?.queryKey);
    expect(keys).toEqual(expect.arrayContaining([queryKeys.reviews("pr1"), queryKeys.multiAgentRunAll()]));
  });
});
