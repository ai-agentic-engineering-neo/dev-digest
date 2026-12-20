/* hooks/multi-agent.ts — React Query hooks for multi-agent review (M7):
   launch several agents on a PR, read the multi-run, and pre-run estimates. */
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AgentEstimate, MultiAgentRun, MultiAgentRunStarted } from "@devdigest/shared";
import { api, ApiError } from "../api";
import { invalidatePrRuns } from "./reviews";
import { queryKeys } from "./query-keys";

/** How often a multi-run is re-read while an agent is still running. */
const POLL_MS = 4000;

/** One multi-run. Polls while any column is running; stops when none is (or the read failed). */
export function useMultiAgentRun(id: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.multiAgentRun(id),
    queryFn: () => api.get<MultiAgentRun>(`/multi-agent-runs/${id}`),
    enabled: !!id,
    refetchInterval: (query) =>
      query.state.status !== "error" && query.state.data?.columns.some((c) => c.status === "running")
        ? POLL_MS
        : false,
  });
}

/** The PR's newest multi-run, or `null` when it has none (a 404). */
export function useLatestMultiAgentRun(prId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.multiAgentLatest(prId),
    queryFn: async () => {
      try {
        return await api.get<MultiAgentRun>(`/pulls/${prId}/multi-agent-runs/latest`);
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      }
    },
    enabled: !!prId,
  });
}

/** Expected duration and cost of each agent on a PR. A failed read leaves the estimates blank. */
export function useAgentEstimates(prId: string | null | undefined, agentIds: string[]) {
  const ids = [...agentIds].sort().join(",");
  return useQuery({
    queryKey: queryKeys.agentEstimates(prId, ids),
    queryFn: () =>
      api.get<AgentEstimate[]>(
        `/agents/estimates?pr_id=${encodeURIComponent(prId ?? "")}&agent_ids=${ids}`,
      ),
    enabled: !!prId && ids.length > 0,
  });
}

/** Launch the agents as one multi-run. Callers pass `meta` when they show the error inline. */
export function useLaunchMultiAgentRun(meta?: { errorUi?: "inline" }) {
  const qc = useQueryClient();
  return useMutation({
    meta,
    mutationFn: ({ prId, agentIds }: { prId: string; agentIds: string[] }) =>
      api.post<MultiAgentRunStarted>(`/pulls/${prId}/multi-agent-runs`, { agent_ids: agentIds }),
    onSuccess: (_d, { prId }) => {
      invalidatePrRuns(qc, prId);
      qc.invalidateQueries({ queryKey: queryKeys.multiAgentLatest(prId) });
    },
  });
}
