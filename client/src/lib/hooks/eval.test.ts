import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { usePromoteEvalRun, useEvalRun, useEvalCases, useCreateEvalCase, useSkillEvalOverview, runRefetchInterval, retryTransient, evalKeys } from "./eval";
import { ApiError } from "../api";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

function wrapper(qc: QueryClient) {
  return ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);
}

describe("eval hooks", () => {
  it("polls every 2 s only while the run is running", () => {
    // running → poll
    expect(runRefetchInterval("running")).toBe(2000);
    // finished or unknown → stop polling
    expect(runRefetchInterval("succeeded")).toBe(false);
    expect(runRefetchInterval(undefined)).toBe(false);
  });

  it("retries network errors, 5xx and 429 but not other HTTP answers", () => {
    // status 0 = network failure
    expect(retryTransient(0, new ApiError("x", 0, "network_error"))).toBe(true);
    // server error and rate limit are transient
    expect(retryTransient(1, new ApiError("x", 503))).toBe(true);
    expect(retryTransient(1, new ApiError("x", 429))).toBe(true);
    // a 404 is final
    expect(retryTransient(0, new ApiError("x", 404))).toBe(false);
    // the budget is 3 attempts
    expect(retryTransient(3, new ApiError("x", 503))).toBe(false);
  });

  it("does not fetch cases without an agent id", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderHook(() => useEvalCases(null), { wrapper: wrapper(new QueryClient()) });
    // no id → no request
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps the last run data and flags connectionLost when a refetch fails", async () => {
    const RUN = { id: "r1", status: "succeeded", results: [] };
    const fetchMock = vi.fn().mockImplementationOnce(() => json(RUN)).mockImplementation(() => json({ error: { code: "x" } }, 400));
    vi.stubGlobal("fetch", fetchMock);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(() => useEvalRun("r1"), { wrapper: wrapper(qc) });
    await waitFor(() => expect(result.current.data).toBeTruthy());
    // healthy so far
    expect(result.current.connectionLost).toBe(false);
    await qc.refetchQueries({ queryKey: evalKeys.run("r1") });
    await waitFor(() => expect(result.current.connectionLost).toBe(true));
    // the previous data is still shown
    expect(result.current.data).toEqual(RUN);
  });

  it("posts only expected_agent_version to the promote route and refreshes agent and eval data", async () => {
    const RESULT = { agent_id: "ag1", agent_version_before: 7, agent_version_after: 8, restored_from_version: 5 };
    const fetchMock = vi.fn().mockImplementation(() => json(RESULT));
    vi.stubGlobal("fetch", fetchMock);
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, "invalidateQueries");
    const { result } = renderHook(() => usePromoteEvalRun("ag1"), { wrapper: wrapper(qc) });
    const out = await result.current.mutateAsync({ runId: "run9", expected_agent_version: 7 });
    // the response is passed through
    expect(out).toEqual(RESULT);
    const [url, init] = fetchMock.mock.calls[0]!;
    // POST to the run's promote path
    expect(String(url)).toMatch(/\/eval-runs\/run9\/promote$/);
    expect((init as RequestInit).method).toBe("POST");
    // the body carries nothing but the expected version
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({ expected_agent_version: 7 });
    const keys = spy.mock.calls.map((c) => c[0]?.queryKey);
    // agent lists, the agent, its versions and all eval data are invalidated
    expect(keys).toEqual([["agents"], ["agent", "ag1"], ["agent-versions", "ag1"], ["eval"]]);
  });

  it("posts a skill owner's new case to the skill's eval-cases path", async () => {
    const fetchMock = vi.fn().mockImplementation(() => json({ id: "c1" }, 201));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useCreateEvalCase({ kind: "skill", id: "sk1" }), {
      wrapper: wrapper(new QueryClient()),
    });
    await result.current.mutateAsync({} as never);
    // skill owner → /skills/:id/eval-cases
    expect(String(fetchMock.mock.calls[0]![0])).toMatch(/\/skills\/sk1\/eval-cases$/);
  });

  it("keeps the last overview and flags connectionLost when a poll fails", async () => {
    const OVERVIEW = { skill_id: "sk1", running: null, recent_runs: [] };
    const fetchMock = vi.fn().mockImplementationOnce(() => json(OVERVIEW)).mockImplementation(() => json({ error: { code: "x" } }, 400));
    vi.stubGlobal("fetch", fetchMock);
    const qc = new QueryClient();
    const { result } = renderHook(() => useSkillEvalOverview("sk1"), { wrapper: wrapper(qc) });
    await waitFor(() => expect(result.current.data).toBeTruthy());
    // healthy so far
    expect(result.current.connectionLost).toBe(false);
    await qc.refetchQueries({ queryKey: evalKeys.skillOverview("sk1") });
    await waitFor(() => expect(result.current.connectionLost).toBe(true));
    // the previous overview is still there
    expect(result.current.data).toEqual(OVERVIEW);
  });
});
